# AI Video Editor — System Architecture

**CapCut-class multi-track editor with AI automation: captions, narration, clipping, hook optimization.**

---

## 1. Core Design Principle: The Timestamp Lock

> **Any word, keyframe, or animation timing attached to media is stored in SOURCE MEDIA TIME (ms from start of that media file). Timeline positions are DERIVED at conform time by mapping source time through each clip's in-point + speed profile.**

This single rule makes the entire system non-destructive and desync-proof:
- **Ripple trim / split / speed ramp** only mutate source-time fields (`src_in_ms`, `duration_src_ms`, `speed[]`)
- **Timeline time** (`start_ms`, `tl_start`, `tl_end`) is computed on demand via `SpeedProfile`
- **Captions, transforms, transcripts** all reference source time → automatically stay in sync

---

## 2. Data Layer (Pydantic Models) — `vstudio/models.py`

### 2.1 Timeline & Tracks
| Model | Purpose |
|-------|---------|
| `Timeline` | Document root: tracks, aspect ratio, fps, caption sets, asset library |
| `Track` | Lane with type (`TrackType`), clips, ducking params (music track) |
| `TrackType` | `BROLL`, `AROLL`, `CAPTION`, `VOICEOVER`, `SFX`, `MUSIC` (stack order = z-index) |
| `Clip` | Placed media: `src_in_ms`, `duration_src_ms`, `speed[]` (SpeedKey), `start_ms` (timeline), `transform`, `reframe`, `transition_in`, `volume`, `transcript_id` |
| `MediaRef` | Source asset pointer: `asset_id`, `path`, `duration_ms`, `width/height`, `fps`, `sample_rate` |

### 2.2 Motion & Retime
| Model | Purpose |
|-------|---------|
| `SpeedKey` | `{t: source_ms, speed: float}` — piecewise-linear in **source time** |
| `SpeedProfile` | Closed-form integral for exact source↔timeline mapping (no drift) |
| `Transform2D` | Keyframed `pos_x`, `pos_y`, `zoom`, `rotation` in source time |
| `KeyframeTrack` | Linear interpolation helper |
| `ReframePlan` | Aspect-ratio crop keyframes + optional subject tracking |

### 2.3 Captions & Transcript
| Model | Purpose |
|-------|---------|
| `Transcript` | Word-level ASR result attached to one media asset (source time) |
| `Word` | `{text, start_ms, end_ms, speaker, confidence}` in source time |
| `CaptionStyle` | Full CapCut preset: font, weight, case, size, stroke, shadow, highlight color, box/pill, animation (`karaoke`/`pop`/`none`), max words/line, safe margins |
| `CaptionLine` | Display chunk: `text`, `word_indices` → `Transcript.words`, `style_id` |
| `CaptionSet` | Caption layer = transcript + grouped lines + style assignment |

### 2.4 Narrator / Script-to-Scene
| Model | Purpose |
|-------|---------|
| `Script` | Beats with `BeatIntent` (HOOK, SETUP, BODY, PAYOFF, CTA) |
| `Narration` | Synthesized VO asset + aligned transcript + `Scene[]` |
| `Scene` | Visual block locked to **exact VO word timings** (audio-first) |

### 2.5 Auto-Clipper
| Model | Purpose |
|-------|---------|
| `ClipCandidate` | Start/end, title, hook line, retention score, completeness report, hook rating, reframe plan, caption style, transcript window |
| `CompletenessReport` | Boundary checks: no mid-sentence cut, no dangling refs |

### 2.6 Hook Rating
| Model | Purpose |
|-------|---------|
| `HookRating` | Total 0-100 + 4×25 sub-scores (CURIOSITY, CLARITY, PROMISE, PACING) |
| `HookFeatures` | Deterministic measurable features (first silence, WPS, question/number/contradiction/direct-address flags, cut count, audio onset) |
| `HookRewrite` | Concrete rewrite / visual variant / caption variant |

---

## 3. Engine Layer

### 3.1 Timeline Engine — `vstudio/timeline.py`

**Core Mutations (all source-time):**
- `add_media()` — place clip on track
- `ripple_insert()` / `ripple_delete()` — insert/remove with gap close
- `ripple_trim_head()` / `ripple_trim_tail()` — trim in source time, ripple timeline
- `split_at()` — split at **timeline** position (converts via `SpeedProfile`)
- `set_speed()` / `add_speed_keyframe()` — piecewise-linear speed ramps
- `set_transform_keyframe()` — motion keyframes in source time
- `set_reframe()` / `set_transition()` / `set_volume()` / `mute()`

**Conform (render prep):**
- `conform_timeline()` → `list[ConformedClip]` with baked per-frame transforms
- `compute_ducking_envelope()` — sidechain music under VO/SFX per frame

**Track Factory:**
- `ensure_default_tracks()` — CapCut lane order (Music bottom → A-Roll top)

**Reframe Helper:**
- `build_reframe_keyframes()` — center-crop keyframes for target aspect

### 3.2 Time Math — `vstudio/time.py`

- `SpeedProfile` — exact piecewise-linear retime with closed-form integrals
  - `source_to_timeline(s)` / `timeline_to_source(t)` — bijective, no drift
  - `speed_at_source(s)` — instantaneous speed
- `retime_word()` — map one transcript word from source to timeline time
- `ms_to_frames()` / `frames_to_ms()` / `ass_timestamp()` / `srt_timestamp()`

### 3.3 Captions Pipeline — `vstudio/captions.py`

1. **ASR** (`ASRProvider.transcribe()`) → `Transcript` (words in source time)
2. **Cleanup** — custom dict, punctuation normalization, speaker labels
3. **Chunk** — `chunk_transcript()` by `max_words_per_line` + pause threshold + speaker change
4. **Style** — assign `CaptionStyle` (karaoke / pop / boxed / lower-third / creator)
5. **Render to ASS** — `render_caption_set_to_ass()` emits Advanced SubStation Alpha with:
   - Karaoke: per-word `\k` timing
   - Pop: inline `\t` scale animation
   - Box/Pill: `\shad` + `\4c` overrides
   - Safe margins, font scaling from design height (1080)

**Providers:** `MockASR`, `FasterWhisperASR` (local, word timestamps)

### 3.4 Narrator Studio — `vstudio/narrator.py`

**Audio-first pipeline:**
1. `script_to_narration_text()` — LLM writes retention-optimized narration per beat
2. `synthesize_narration()` — TTS → single VO audio file
3. `align_narration()` — ASR on VO → word timestamps (source time of VO file)
4. `map_beats_to_audio()` — greedy text alignment → exact `[start_ms, end_ms]` per beat
5. `generate_visual_directions()` — LLM outputs literal visual per beat
6. `script_to_narration()` — end-to-end → `Narration` with `Scene[]` locked to VO timing

**Providers:** `MockLLM`/`OpenAILLM`, `MockTTS`/`EdgeTTS`/`ElevenLabsTTS`

### 3.5 Auto-Clipper — `vstudio/clipper.py`

**Strategy:**
1. `segment_transcript()` — split at long pauses / max duration
2. `compute_retention_features()` — deterministic: WPM, lexical density, question/number/contradiction/direct-address, pause structure
3. `semantic_retention_score()` — LLM holistic 0-100
4. `combined_retention_score()` — 40% deterministic + 60% semantic
5. `refine_boundaries()` — snap to word edges, expand for context
6. `check_completeness()` — no mid-sentence cut, no dangling refs, proper caps/punctuation
6. `rate_hook()` on first 3s of each window
7. Output top-N `ClipCandidate` with reframe plan + caption style

### 3.6 Hook Rating — `vstudio/hooks.py`

**Rubric (each 0-25 = total 0-100):**
| Criterion | Deterministic Signals |
|-----------|----------------------|
| CURIOSITY | question, contradiction, number, immediate speech |
| CLARITY | no dead air, clear audio onset, concise first line, stable visual |
| PROMISE | direct address ("you"), number, substantive opening, stakes |
| PACING | 2-3.5 WPS ideal, quick to point, tight first sentence |

**Blend:** 40% deterministic + 60% LLM semantic
**Rewrites:** LLM generates 3 hook rewrites + 1 visual variant + 1 caption variant

---

## 4. API Contracts — `vstudio/api.py` (FastAPI)

### 4.1 Projects
- `POST /projects` — create timeline with default tracks
- `GET /projects/{pid}` / `GET /projects` / `DELETE /projects/{pid}`

### 4.2 Assets
- `POST /assets` — upload media (ffprobe for duration)
- `GET /assets/{aid}`

### 4.3 Clips (Timeline Mutations)
- `POST /projects/{pid}/clips` — add clip
- `PATCH /projects/{pid}/clips/{cid}/move` — reposition
- `PATCH /projects/{pid}/clips/{cid}/trim` — ripple trim head/tail
- `POST /projects/{pid}/clips/{cid}/split` — split at playhead
- `DELETE /projects/{pid}/clips/{cid}` — ripple delete
- `PATCH /projects/{pid}/clips/{cid}/speed` — speed ramp keys
- `PATCH /projects/{pid}/clips/{cid}/transform` — motion keyframe

### 4.4 Conform / Render
- `POST /projects/{pid}/conform` — returns `ConformedClip[]` with baked timing

### 4.5 Captions
- `POST /projects/{pid}/captions/generate` — ASR → cleanup → chunk → `CaptionSet`
- `GET /projects/{pid}/captions/{capset_id}/ass` — export ASS

### 4.6 Narration
- `POST /projects/{pid}/narration` — Script → VO → aligned scenes → adds VO clip

### 4.7 Auto-Clipper
- `POST /clipper/candidates` — long-form transcript → ranked `ClipCandidate[]`

### 4.8 Hook Rating
- `POST /hooks/rate` — transcript → `HookRating` with rewrites

### 4.9 Styles
- `GET /styles/presets` — CapCut-style preset catalog

---

## 5. Provider Interfaces (Pluggable) — `vstudio/providers.py`

| Interface | Mock | Production |
|-----------|------|------------|
| `LLMProvider` | `MockLLM` | `OpenAILLM` (OpenAI/Azure/vLLM) |
| `TTSProvider` | `MockTTS` | `EdgeTTS` (free), `ElevenLabsTTS` |
| `ASRProvider` | `MockASR` | `FasterWhisperASR` (local, word timestamps) |

All providers expose sync + async (`acomplete`, `asynthesize`, `atranscribe`).

---

## 6. Render Pipeline (Reference)

```
Timeline (source-time model)
    │
    ├─► conform_timeline() ──► ConformedClip[] (tl_start, tl_end, per-frame transform)
    │
    ├─► compute_ducking_envelope() ──► [(frame_ms, gain)] for music track
    │
    ├─► render_caption_set_to_ass() ──► .ass file (timeline-time timestamps)
    │
    └─► build_ffmpeg_plan() ──► filter_complex
         │
         ├─ Video: concat/overlay per track (A-Roll base, B-Roll overlay, captions burn-in)
         ├─ Audio: mix VO/SFX/MUSIC with ducking envelope
         └─ Output: mp4 (H.264/HEVC) + loudness norm
```

**FFmpeg Filter Graph Structure:**
```
[0:v]scale=1080:1920:force_original_aspect_ratio=decrease,pad=1080:1920:(ow-iw)/2:(oh-ih)/2,setsar=1[v0]
[1:v]...[v1]
[v0][v1]overlay=enable='between(t,start,end)'[v2]
[v2]subtitles=captions.ass:force_style='Fontsize=64'[vout]

[0:a]volume=1.0[a0]
[1:a]volume=1.0,adelay=...[a1]
[2:a]volume=ducking_envelope(t)[a2]
[a0][a1][a2]amix=inputs=3:duration=longest:normalize=0[aout]
```

---

## 7. Key Algorithms

### 7.1 Speed Profile Integral (Exact, No Drift)
For linear speed `v(s) = v0 + m·(s - t0)` on `[t0, t1]`:
```
Δtimeline = ∫ ds / v(s)
  = (t1 - t0) / v0                    if m ≈ 0 (constant)
  = (1/m) · ln(v1 / v0)               if m ≠ 0 (linear ramp)
```
Inverse uses `exp(m·u)` — bijective, closed-form.

### 7.2 Ducking Envelope (Single-Pass Sidechain)
Per-frame gain for music track:
```
if voice_active:
    gain = max(target_ducked, gain - (1 - target_ducked) * dt / attack)
else:
    gain = min(1.0, gain + (1 - target_ducked) * dt / release)
```
`attack`/`release`/`threshold`/`depth` from music track settings.

### 7.3 Caption Chunking
Greedy: accumulate words until `max_words_per_line` OR pause ≥ threshold OR speaker change.

### 7.4 Beat→Audio Mapping
Greedy token overlap between normalized narration paragraphs and ASR words.

### 7.5 Hook Feature Extraction
First 3s of transcript → measurable signals (silence, WPS, linguistic markers, cut count, audio onset).

---

## 8. Extensibility Points

| Extension | Where |
|-----------|-------|
| New caption animation | `CaptionAnim` enum + `render_caption_set_to_ass()` branch |
| New track type | `TrackType` enum + `ensure_default_tracks()` order |
| New transition | `TransitionKind` enum + FFmpeg filter in render |
| New ASR/LLM/TTS | Implement provider interface + register in DI |
| New hook criterion | `HookCriterion` enum + scorer in `DET_SCORERS` + prompt update |
| New clipper signal | `compute_retention_features()` + weight in `combined_retention_score()` |

---

## 9. Running the API

```bash
# Install
pip install -e "ai-video-editor[api,asr,tts,llm]"

# Set keys (optional — uses mocks without)
export OPENAI_API_KEY=sk-...
export EDGE_TTS=1
export WHISPER=1

# Run
uvicorn vstudio.api:app --reload --port 8000
```

**OpenAPI docs:** `http://localhost:8000/docs`

---

## 10. Example Workflow (Python)

```python
from vstudio.models import Timeline, AspectRatio, TrackType, CaptionStyle, CaptionAnim, Script, Beat, BeatIntent
from vstudio.timeline import ensure_default_tracks, add_media, conform_timeline
from vstudio.captions import generate_captions, CaptionStyle
from vstudio.narrator import script_to_narration
from vstudio.clipper import generate_candidates
from vstudio.hooks import rate_hook
from vstudio.providers import MockLLM, MockTTS, MockASR

# 1. Create project
tl = Timeline(name="My Short", aspect=AspectRatio.PORTRAIT_9_16)
ensure_default_tracks(tl)

# 2. Add media (mock asset)
from vstudio.models import MediaRef
media = MediaRef(asset_id="vid_1", path="input.mp4", media_type="video", duration_ms=60_000)
add_media(tl, media, TrackType.AROLL, at_ms=0)

# 3. Generate captions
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
# VO clip auto-added to timeline

# 5. Auto-clip long form
candidates = generate_candidates(tl.id, tx, MockLLM(), max_candidates=3)
for c in candidates:
    print(f"{c.score:.0f} | {c.start_ms/1000:.1f}-{c.end_ms/1000:.1f}s | {c.hook_line}")

# 6. Rate hook
rating = rate_hook(tx, MockLLM())
print(f"Hook: {rating.total}/100 | weak: {rating.weak_spots}")
for r in rating.rewrites:
    print(f"  {r.kind}: {r.text}")

# 7. Conform for render
conformed = conform_timeline(tl)
for c in conformed:
    print(f"{c.clip.id} | {c.tl_start:.0f}-{c.tl_end:.0f}ms | zoom={c.transform_at[0][2]:.2f}")
```

---

## 11. File Structure

```
ai-video-editor/
├── src/vstudio/
│   ├── __init__.py
│   ├── models.py          # Domain models (Pydantic)
│   ├── time.py            # SpeedProfile, retime math
│   ├── timeline.py        # Multi-track engine, mutations, conform
│   ├── captions.py        # ASR → cleanup → chunk → ASS render
│   ├── narrator.py        # Script → VO → aligned scenes
│   ├── clipper.py         # Long-form → short candidates
│   ├── hooks.py           # Hook rating + rewrites
│   ├── providers.py       # LLM/TTS/ASR interfaces + mocks
│   └── api.py             # FastAPI REST contracts
├── pyproject.toml
├── requirements.txt
└── ARCHITECTURE.md
```

---

## 12. Design Decisions & Rationale

| Decision | Rationale |
|----------|-----------|
| Source-time model | Eliminates desync; ripple/speed/trim are simple arithmetic |
| Piecewise-linear speed | Exact closed-form integral; supports smooth ramps |
| ASS for captions | Industry standard; supports karaoke/pop/box natively; burns cleanly in FFmpeg |
| Audio-first narration | Visuals slave to VO → perfect sync, natural pacing |
| Deterministic + LLM scoring | Ground truth features prevent hallucination; LLM adds semantic nuance |
| Completeness check | Prevents "mid-sentence cutoff" clips that feel broken |
| Provider interfaces | Swap local/cloud models without changing pipeline code |
| FastAPI contracts | Frontend-agnostic; enables web, desktop, CLI clients |

---

## 13. Next Steps (Roadmap)

- [ ] **FFmpeg render implementation** — full filter_complex builder with hardware accel
- [ ] **Subject tracking reframe** — integrate MediaPipe/YOLO for `follow_subject=True`
- [ ] **Caption style editor UI** — live preview of CaptionStyle controls
- [ ] **Beat-level visual search** — auto-match Scene.visual to stock library (Pexels/Storyblocks)
- [ ] **Hook A/B testing** — generate multiple hook variants, score, pick winner
- [ ] **Multi-language captions** — translation + per-language style overrides
- [ ] **Collaborative editing** — CRDT/OT for real-time multi-user timeline
- [ ] **Plugin system** — custom transitions, effects, caption animations via WASM