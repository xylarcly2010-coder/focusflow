# AI Video Editor — CapCut-Class Engine

> **Multi-track timeline • Kinetic captions • AI narrator • Auto-clipping • Hook optimization**

A production-ready Python reference implementation of an AI-powered video editor that replicates CapCut's fast timeline editing experience while adding automated captions with kinetic styles, AI narrator voiceovers, automated long-to-short clipping, and objective hook rating.

---

## ✨ Core Capabilities

| Capability | Description |
|------------|-------------|
| **🎬 Multi-Track Timeline** | Video/B-roll, A-roll/avatar, kinetic captions, voiceover, SFX, music with ducking. Non-destructive: ripple trim, split, speed ramp, keyframed zoom/pan, transitions, aspect-ratio reframing (9:16, 1:1, 16:9 with subject tracking). |
| **📝 Auto-Captions & Kinetic Styles** | Word-level ASR → cleanup → chunking → **5 CapCut-style presets**: Karaoke highlight, Pop bounce, Boxed headline, Pill lower-third, Creator high-contrast. Full per-style controls (font, weight, case, size, stroke, shadow, highlight color, max words/line, safe margins). |
| **🎙️ AI Narrator (Script-to-Scene)** | Script beats (Hook/Setup/Body/Payoff/CTA) → LLM writes retention-optimized narration → TTS synthesis → ASR alignment → **Scenes locked to exact VO word timings** (audio-first). |
| **✂️ Auto-Clipper (Long→Short)** | Detects self-contained high-retention moments from long videos/transcripts. Outputs ranked candidates with start/end, reframed vertical framing, auto title/captions, **narrative completeness check** (no mid-sentence cutoffs). |
| **🎯 Hook Rating & Optimization** | Scores opening 1-3s across 4 criteria (Curiosity, Clarity, Promise, Pacing) → 0-100 total with sub-scores. Identifies weak spots + generates **concrete rewrites + visual/caption opening variants**. |

---

## 🏗 Architecture

### The Timestamp Lock (Core Design Principle)

> **Any word, keyframe, or animation timing attached to media is stored in SOURCE MEDIA TIME (ms from start of that media file). Timeline positions are DERIVED at conform time by mapping source time through each clip's in-point + speed profile.**

This single rule makes the entire system non-destructive and desync-proof:
- Ripple trim / split / speed ramp only mutate source-time fields
- Timeline time is computed on demand via `SpeedProfile` (closed-form integral, no drift)
- Captions, transforms, transcripts all reference source time → automatically stay in sync

### Module Map

```
vstudio/
├── models.py      # Pydantic domain models (single source of truth)
├── time.py        # SpeedProfile, exact source↔timeline retime math
├── timeline.py    # Multi-track engine, mutations, conform, ducking
├── captions.py    # ASR → cleanup → chunk → kinetic ASS render
├── narrator.py    # Script → VO → aligned scenes (audio-first)
├── clipper.py     # Long-form → short candidates + completeness
├── hooks.py       # Hook rating rubric + rewrites
├── providers.py   # Pluggable LLM/TTS/ASR interfaces + mocks
└── api.py         # FastAPI REST contracts (OpenAPI)
```

---

## 🚀 Quick Start

### Run the full studio (AI backend + adapter + frontend)

```powershell
# Starts all three servers
.\scripts\start_studio.ps1
```

| Service | URL | Purpose |
|---------|-----|---------|
| Frontend | http://localhost:3000 | VANTA Studio editor |
| Editor API (adapter) | http://localhost:8000 | `/api/generate`, `/api/transcribe`, `/api/export` |
| AI render backend | http://localhost:8787 | Gemini script + Hugging Face text-to-video + TTS + ffmpeg |

The adapter calls the AI render backend for footage, so **both** must be running.
Check before rendering:

```powershell
Invoke-RestMethod http://localhost:8000/api/health | ConvertTo-Json -Depth 4
# video_ready: true  -> a real text-to-video backend is reachable
```

### How a clip is generated (no placeholders)

```
Browser  ──POST /api/generate──▶  adapter (:8000)
                                    │
                                    ├─▶ AI backend (:8787)
                                    │     ├─ Gemini  → scene script (falls back to the raw prompt, with a warning)
                                    │     ├─ TTS     → narration + sentence timings
                                    │     └─ HF Space → real text-to-video frames
                                    │
                                    ├─ download the rendered MP4 + narration
                                    ├─ scale/pad to the canvas, trim to the requested length
                                    └─ serve from /generated/  →  browser plays the real footage
```

If the video model fails, the request fails with the provider's error. The
pipeline never substitutes a test pattern, colour bars or a mock clip.

### Adapter environment

Real providers need Python 3.12 (faster-whisper wheels) — the repo keeps one in
`.venv`:

```powershell
uv venv --python 3.12 .venv
uv pip install --python ".venv\Scripts\python.exe" `
    "pydantic>=2.6" "numpy>=1.26" "faster-whisper>=1.0" "edge-tts>=6.1" `
    "fastapi>=0.110" "uvicorn[standard]>=0.29" "httpx>=0.27" "av==16.1.0"
```

`av==16.1.0` is pinned because newer PyAV releases dropped the `metadata_errors`
argument that faster-whisper passes to `av.open()`.

FFmpeg must be on `PATH` (rendering, probing and thumbnails all use it).

### Run API Server

```bash
# Optional: set real provider keys
export OPENAI_API_KEY=sk-...
export EDGE_TTS=1
export WHISPER=1

uvicorn vstudio.api:app --reload --port 8000
```

The editor uses `vstudio.api_adapter:app` (the same port, see the start script).
Provider mocks are **opt-in**: without `VSTUDIO_ALLOW_MOCKS=1` a missing
provider returns `503` with an actionable message instead of inventing
captions, narration or analysis.

**OpenAPI Docs:** http://localhost:8000/docs

### Adapter endpoints (used by the frontend)

| Endpoint | Purpose |
|----------|---------|
| `POST /api/generate` | Prompt → real text-to-video render → normalised MP4 (`/generated/video_*.mp4`) |
| `POST /api/transcribe` | Audio → faster-whisper word timestamps → caption lines |
| `POST /api/tts` | Text → EdgeTTS voiceover → `/generated/tts_*.mp3` |
| `POST /api/export` | Project state → FFmpeg render with burned captions (`/generated/export_*.mp4`) |
| `GET /api/health`, `GET /health` | Adapter + provider status (incl. `video_ready`) |
| `GET /generated/...` | Static media produced by the adapter |

### Voiceovers and captions

```powershell
# Real speech for a voiceover track
$line = @{ text = "Tokyo never sleeps, and neither does the camera." } | ConvertTo-Json
$speech = Invoke-RestMethod http://localhost:8000/api/tts -Method Post -ContentType "application/json" -Body $line
$speech.audio_url    # /generated/tts_*.mp3

# Real captions from that audio (faster-whisper)
$asr = @{ audio_url = $speech.audio_url; duration = $speech.duration } | ConvertTo-Json
$caps = Invoke-RestMethod http://localhost:8000/api/transcribe -Method Post -ContentType "application/json" -Body $asr
$caps.captions       # [{ text, start, end, size, color, y, style }]
```

The captions are burned in with ASS: `WrapStyle: 0`, explicit side margins of
8% of the canvas width and manual word wrapping, so long lines wrap inside the
safe area of a 9:16 frame instead of running off the edge.

### Verifying the output is real footage

One command runs the whole check (health → generate → probe → frame analysis →
export → caption safe-area):

```powershell
.\scripts\verify_pipeline.ps1
# or: .\.venv\Scripts\python.exe scripts\verify_pipeline.py --prompt "A lone cyclist in neon Tokyo"
```

```
[PASS] editor API is up
[PASS] a real video model is reachable (video_ready) - cutline, huggingface
[PASS] ffmpeg is available
[PASS] the clip is H.264 video - h264
[PASS] the clip is vertical 720x1280 - 720x1280
[PASS] the clip has the requested duration - 5.00s
[PASS] the frame is real footage, not a test pattern - 981 distinct colours, saturation 0.7, harsh 0.699
       (a testsrc2 reference scores 649 colours, saturation 1.0, harsh 1.0)
[PASS] the export succeeded
[PASS] the export contains the real footage - mean difference 4.60 (0-8 = identical frames)
[PASS] the caption stays inside the safe area - text x=145..577, safe area 57..663
```

Manual equivalent:

```powershell
# 1. The adapter can reach a real video model
Invoke-RestMethod http://localhost:8000/api/health | ConvertTo-Json -Depth 4
#    video_ready: true

# 2. Generate a clip (this renders on the real GPU - it takes a minute)
$body = @{ prompt = "A lone cyclist in neon Tokyo"; preset = "cinematic"; aspect = "9:16"; duration = 5 } | ConvertTo-Json
$clip = Invoke-RestMethod http://localhost:8000/api/generate -Method Post -ContentType "application/json" -Body $body
$clip.media.src

# 3. Inspect the file that was produced
ffprobe -v error -show_entries stream=codec_name,width,height -show_entries format=duration `
        -of default=noprint_wrappers=1 <path from $clip.media.src>

# 4. Look at an actual frame - this must show the generated scene,
#    not colour bars / a checkerboard
ffmpeg -y -ss 2 -i <path> -frames:v 1 frame.png
```

A placeholder render shows `testsrc2` geometry (colour bars, a checkerboard,
diagonal gradients). If you see that, the render did **not** happen - check
`ai-backend.log` and `/api/health`.

### Debug / log checks

| Log | Shows |
|-----|-------|
| `ai-backend.log` | Gemini script, narration timing, HF Space progress, cache hits |
| `ai-backend.err.log` | Render failures with the provider's message |
| `adapter.log` | Adapter requests and FFmpeg commands |
| `adapter.err.log` | Adapter tracebacks |
| `generated/videos/` | The raw rendered clips (one file per scene) |
| `generated/cache/` | Cached renders (identical prompts do not spend GPU quota) |

Common failures, all surfaced to the editor instead of being hidden:

- **ZeroGPU quota exhausted** — the free Hugging Face GPU quota is spent. Add
  `HF_TOKEN` to `.env` or wait for the quota to reset.
- **Gemini 503** — the script agent is overloaded. The raw prompt is used
  instead and a warning is returned; the footage is still rendered for real.
- **TTS failure** — that narration segment is silent in the export and a
  warning is returned.

### Run Demo (End-to-End Workflow)

```bash
python demo.py
```

### Run Tests

```bash
pytest tests/ -v
```

---

## 📚 API Contracts (FastAPI)

### Projects
- `POST /projects` — Create timeline with default CapCut tracks
- `GET /projects/{pid}` / `GET /projects` / `DELETE /projects/{pid}`

### Assets
- `POST /assets` — Upload media (auto ffprobe duration)
- `GET /assets/{aid}`

### Timeline Editing (All Non-Destructive)
- `POST /projects/{pid}/clips` — Add clip to track
- `PATCH /projects/{pid}/clips/{cid}/move` — Reposition
- `PATCH /projects/{pid}/clips/{cid}/trim` — Ripple trim head/tail
- `POST /projects/{pid}/clips/{cid}/split` — Split at playhead
- `DELETE /projects/{pid}/clips/{cid}` — Ripple delete
- `PATCH /projects/{pid}/clips/{cid}/speed` — Speed ramp keyframes
- `PATCH /projects/{pid}/clips/{cid}/transform` — Motion keyframe (pos/zoom/rot)

### Conform & Render
- `POST /projects/{pid}/conform` → `ConformedClip[]` with baked per-frame timing

### Captions
- `POST /projects/{pid}/captions/generate` — ASR → cleanup → chunk → CaptionSet
- `GET /projects/{pid}/captions/{capset_id}/ass` — Export ASS (Advanced SubStation Alpha)

### AI Narrator
- `POST /projects/{pid}/narration` — Script → VO → aligned scenes → adds VO clip

### Auto-Clipper
- `POST /clipper/candidates` — Long-form transcript → ranked `ClipCandidate[]`

### Hook Rating
- `POST /hooks/rate` — Transcript → `HookRating` with rewrites

### Styles
- `GET /styles/presets` — CapCut-style preset catalog (5 presets)

---

## 🎨 Caption Style Presets (CapCut Parity)

| Preset | Animation | Key Features |
|--------|-----------|--------------|
| **Karaoke Highlight** | `karaoke` | Word-by-word fill, yellow highlight, 5 words/line |
| **Pop Bounce** | `pop` | Per-word scale pop (1.35×), uppercase, Bangers font |
| **Boxed Headline** | `none` | Boxed background, uppercase, Anton font, 900 weight |
| **Pill Lower Third** | `karaoke` | Rounded pill bg, Inter font, safe margin 22% |
| **Creator High Contrast** | `karaoke` | 5px black stroke, green highlight, uppercase |

**All controls exposed:** font family, weight, case, size, stroke width/color, shadow, highlight color, text color, box/pill toggle, bg color, max words/line, safe margins (top/bottom), line gap, pop scale.

---

## 🔌 Provider System (Pluggable)

| Interface | Mock (Offline) | Production |
|-----------|----------------|------------|
| `LLMProvider` | `MockLLM` | `OpenAILLM` (OpenAI/Azure/vLLM) |
| `TTSProvider` | `MockTTS` | `EdgeTTS` (free), `ElevenLabsTTS` |
| `ASRProvider` | `MockASR` | `FasterWhisperASR` (local, word timestamps) |

Swap implementations without changing pipeline code.

---

## 🧪 Example Workflow (Python)

```python
from vstudio.models import Timeline, AspectRatio, TrackType, CaptionStyle, CaptionAnim, Script, Beat, BeatIntent
from vstudio.timeline import ensure_default_tracks, add_media, conform_timeline
from vstudio.captions import generate_captions
from vstudio.narrator import script_to_narration
from vstudio.clipper import generate_candidates
from vstudio.hooks import rate_hook
from vstudio.providers import MockLLM, MockTTS, MockASR

# 1. Project + tracks
tl = Timeline(name="My Short", aspect=AspectRatio.PORTRAIT_9_16)
ensure_default_tracks(tl)

# 2. Add media
media = MediaRef(asset_id="vid1", path="input.mp4", media_type="video", duration_ms=60_000)
add_media(tl, media, TrackType.AROLL, at_ms=0)

# 3. Captions
style = CaptionStyle(name="Karaoke", anim=CaptionAnim.KARAOKE, highlight_color="#FFD60A")
tx, capset = generate_captions("input.mp4", style, asr=MockASR())
tl.captions.append(capset)

# 4. Script → Narration → Scenes
script = Script(title="Hook Test", beats=[
    Beat(intent=BeatIntent.HOOK, text="Stop making this beginner mistake."),
    Beat(intent=BeatIntent.SETUP, text="It costs you hours every week."),
    Beat(intent=BeatIntent.BODY, text="Here is the three-step fix."),
    Beat(intent=BeatIntent.PAYOFF, text="You will save 10 hours a week."),
    Beat(intent=BeatIntent.CTA, text="Try it today."),
])
narration = script_to_narration(script, "en-US-AriaNeural", MockLLM(), MockTTS(), MockASR(), "./out")

# 5. Auto-clip
candidates = generate_candidates(tl.id, tx, MockLLM(), max_candidates=3)

# 6. Hook rating
rating = rate_hook(tx, MockLLM())

# 7. Conform for render
conformed = conform_timeline(tl)
```

---

## 📐 Key Algorithms

### Speed Profile Integral (Exact, No Drift)
For linear speed `v(s) = v0 + m·(s - t0)` on `[t0, t1]`:
```
Δtimeline = ∫ ds / v(s)
  = (t1 - t0) / v0                    if m ≈ 0 (constant)
  = (1/m) · ln(v1 / v0)               if m ≠ 0 (linear ramp)
```
Inverse uses `exp(m·u)` — bijective, closed-form.

### Ducking Envelope (Single-Pass Sidechain)
Per-frame gain for music track:
```
if voice_active:
    gain = max(target_ducked, gain - (1 - target_ducked) * dt / attack)
else:
    gain = min(1.0, gain + (1 - target_ducked) * dt / release)
```

### Hook Rubric (Each 0-25 = Total 0-100)
| Criterion | Deterministic Signals |
|-----------|----------------------|
| **CURIOSITY** | Question, contradiction, number, immediate speech |
| **CLARITY** | No dead air, clear audio onset, concise first line, stable visual |
| **PROMISE** | Direct address ("you"), number, substantive opening, stakes |
| **PACING** | 2-3.5 WPS ideal, quick to point, tight first sentence |

Blend: 40% deterministic + 60% LLM semantic → rewrites generated for weak spots.

---

## 🗺 Roadmap

- [x] **FFmpeg Render Implementation** — Adapter renders the timeline to MP4 (concat, audio mix, burned ASS captions, text overlays)
- [ ] **Subject Tracking Reframe** — MediaPipe/YOLO integration for `follow_subject=True`
- [ ] **Caption Style Editor UI** — Live preview of CaptionStyle controls
- [ ] **Beat-Level Visual Search** — Auto-match Scene.visual to stock library (Pexels/Storyblocks)
- [ ] **Hook A/B Testing** — Generate multiple hook variants, score, pick winner
- [ ] **Multi-Language Captions** — Translation + per-language style overrides
- [ ] **Collaborative Editing** — CRDT/OT for real-time multi-user timeline
- [ ] **Plugin System** — Custom transitions, effects, caption animations via WASM

---

## 📄 License

MIT — See [LICENSE](LICENSE)

---

## 🙏 Acknowledgments

- **CapCut** — For the timeline UX and caption style paradigms
- **faster-whisper** — Local word-level ASR
- **Edge TTS** — Free high-quality synthesis
- **ASS (Advanced SubStation Alpha)** — Industry-standard caption format