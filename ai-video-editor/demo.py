#!/usr/bin/env python
"""Demo script — end-to-end AI video editor workflow.

Run: python demo.py
"""

from pathlib import Path

from vstudio.models import (
    Timeline,
    AspectRatio,
    TrackType,
    MediaRef,
    CaptionStyle,
    CaptionAnim,
    Script,
    Beat,
    BeatIntent,
)
from vstudio.timeline import ensure_default_tracks, add_media, conform_timeline
from vstudio.captions import generate_captions, CaptionStyle
from vstudio.narrator import script_to_narration
from vstudio.clipper import generate_candidates
from vstudio.hooks import rate_hook
from vstudio.providers import MockLLM, MockTTS, MockASR


def print_header(title: str):
    print(f"\n{'='*60}")
    print(f"  {title}")
    print(f"{'='*60}")


def print_sub(title: str):
    print(f"\n--- {title} ---")


def main():
    output_dir = Path("./demo_output")
    output_dir.mkdir(exist_ok=True)

    # =========================================================================
    # 1. CREATE PROJECT & DEFAULT TRACKS
    # =========================================================================
    print_header("1. PROJECT SETUP")
    tl = Timeline(name="AI Demo Short", aspect=AspectRatio.PORTRAIT_9_16, fps=30.0)
    ensure_default_tracks(tl)
    print(f"Created timeline: {tl.name} ({tl.aspect.value} @ {tl.fps}fps)")
    print(f"Default tracks: {[f'{t.type.value}({t.name})' for t in tl.tracks]}")

    # =========================================================================
    # 2. ADD A-ROLL MEDIA (main video)
    # =========================================================================
    print_header("2. ADD MEDIA")
    media = MediaRef(
        asset_id="demo_vid_001",
        path="demo_input.mp4",
        media_type="video",
        duration_ms=45_000,  # 45 second source
        width=1920,
        height=1080,
        fps=30.0,
    )
    clip = add_media(tl, media, TrackType.AROLL, at_ms=0, duration_src_ms=30_000)
    print(f"Placed clip: {clip.id} on {TrackType.AROLL.value} at 0ms, duration_src={clip.duration_src_ms}ms")
    print(f"  Timeline duration: {clip.timeline_duration_ms:.0f}ms")

    # Add B-roll overlay
    broll_media = MediaRef(
        asset_id="demo_broll_001",
        path="demo_broll.mp4",
        media_type="video",
        duration_ms=10_000,
        width=1920,
        height=1080,
    )
    broll_clip = add_media(tl, broll_media, TrackType.BROLL, at_ms=5_000, duration_src_ms=8_000)
    broll_clip.transform.pos_x.keyframes = []  # centered
    print(f"Added B-roll: {broll_clip.id} at 5000ms")

    # =========================================================================
    # 3. AUTO-CAPTIONS WITH KINETIC STYLES
    # =========================================================================
    print_header("3. AUTO-CAPTIONS (KINETIC STYLES)")

    # Preset 1: Karaoke highlight (word-by-word fill)
    karaoke_style = CaptionStyle(
        name="Karaoke Highlight",
        font_family="Montserrat",
        weight=800,
        case="none",
        size=64,
        stroke_width=3,
        stroke_color="#000000",
        highlight_color="#FFD60A",
        text_color="#FFFFFF",
        anim=CaptionAnim.KARAOKE,
        max_words_per_line=5,
        safe_margin_bottom=0.16,
    )

    # Preset 2: Pop bounce (per-word scale pop)
    pop_style = CaptionStyle(
        name="Pop Bounce",
        font_family="Bangers",
        weight=700,
        case="upper",
        size=58,
        stroke_width=4,
        stroke_color="#000000",
        highlight_color="#00FF88",
        text_color="#FFFFFF",
        anim=CaptionAnim.POP,
        pop_scale=1.4,
        max_words_per_line=4,
        safe_margin_bottom=0.18,
    )

    # Preset 3: Boxed headline (uppercase, boxed)
    boxed_style = CaptionStyle(
        name="Boxed Headline",
        font_family="Anton",
        weight=900,
        case="upper",
        size=72,
        stroke_width=0,
        stroke_color="#000000",
        highlight_color="#FFD60A",
        text_color="#FFFFFF",
        box=True,
        bg_color="rgba(0,0,0,0.7)",
        anim=CaptionAnim.NONE,
        max_words_per_line=6,
        safe_margin_bottom=0.14,
    )

    # Preset 4: Pill lower-third
    pill_style = CaptionStyle(
        name="Pill Lower Third",
        font_family="Inter",
        weight=600,
        case="none",
        size=48,
        stroke_width=0,
        stroke_color="#000000",
        highlight_color="#FFD60A",
        text_color="#FFFFFF",
        pill=True,
        bg_color="rgba(0,0,0,0.65)",
        anim=CaptionAnim.KARAOKE,
        max_words_per_line=8,
        safe_margin_bottom=0.22,
    )

    # Preset 5: Creator high-contrast
    creator_style = CaptionStyle(
        name="Creator High Contrast",
        font_family="Montserrat",
        weight=900,
        case="upper",
        size=60,
        stroke_width=5,
        stroke_color="#000000",
        highlight_color="#00FF88",
        text_color="#FFFFFF",
        anim=CaptionAnim.KARAOKE,
        max_words_per_line=5,
        safe_margin_bottom=0.16,
    )

    print_sub("Available Caption Presets")
    for s in [karaoke_style, pop_style, boxed_style, pill_style, creator_style]:
        print(f"  • {s.name}: anim={s.anim.value}, font={s.font_family}, size={s.size}, "
              f"stroke={s.stroke_width}, highlight={s.highlight_color}, "
              f"box={s.box}, pill={s.pill}, max_words={s.max_words_per_line}")

    # Generate captions for the A-roll
    print_sub("Generating captions (Karaoke style)...")
    tx, capset = generate_captions("demo_input.mp4", karaoke_style, asr=MockASR())
    tl.captions.append(capset)
    print(f"  Transcript: {len(tx.words)} words, {tx.duration_ms:.0f}ms")
    print(f"  CaptionSet: {capset.id}, {len(capset.lines)} lines")
    for i, line in enumerate(capset.lines[:3]):
        words_preview = " ".join(tx.words[idx].text for idx in line.word_indices[:8])
        print(f"    Line {i+1}: [{len(line.word_indices)} words] \"{words_preview}...\"")

    # =========================================================================
    # 4. AI NARRATOR: SCRIPT → VO → SCENES
    # =========================================================================
    print_header("4. AI NARRATOR (SCRIPT-TO-SCENE)")

    script = Script(
        title="Productivity Hook",
        audience="developers, creators",
        goal="teach a 3-step workflow fix",
        beats=[
            Beat(intent=BeatIntent.HOOK, text="Stop making this beginner mistake that wastes hours."),
            Beat(intent=BeatIntent.SETUP, text="Most people try to fix symptoms instead of the root cause."),
            Beat(intent=BeatIntent.BODY, text="Step one: audit your time. Step two: batch similar tasks. Step three: automate the rest."),
            Beat(intent=BeatIntent.PAYOFF, text="This exact system saved me 10 hours every single week."),
            Beat(intent=BeatIntent.CTA, text="Click the link to get my free audit template."),
        ],
    )

    print_sub("Script Beats")
    for b in script.beats:
        print(f"  [{b.intent.value:7s}] {b.text}")

    print_sub("Running: Script → LLM Narration → TTS → ASR Alignment → Scene Map")
    narration = script_to_narration(
        script,
        voice_id="en-US-AriaNeural",
        llm=MockLLM(),
        tts=MockTTS(),
        asr=MockASR(),
        output_dir=str(output_dir),
    )

    print(f"  Voiceover asset: {narration.vo_asset_id}")
    print(f"  Transcript: {narration.transcript_id} ({len(narration.scenes)} scenes)")
    print(f"  Total duration: {narration.total_ms:.0f}ms")

    print_sub("Scenes (locked to VO audio timing)")
    for s in narration.scenes:
        dur = s.end_ms - s.start_ms
        print(f"  {s.beat_id[:8]}: {s.start_ms:.0f}-{s.end_ms:.0f}ms ({dur:.0f}ms) | "
              f"Visual: {s.visual[:50]}...")

    # VO clip was auto-added to timeline
    vo_tracks = tl.tracks_of(TrackType.VOICEOVER)
    if vo_tracks and vo_tracks[0].clips:
        vo_clip = vo_tracks[0].clips[0]
        print(f"\n  VO clip added to timeline: {vo_clip.id} at {vo_clip.start_ms}ms")

    # =========================================================================
    # 5. AUTO-CLIPPER: LONG-FORM → SHORT CANDIDATES
    # =========================================================================
    print_header("5. AUTO-CLIPPER (LONG → SHORT)")

    # Simulate a longer transcript (45s)
    from vstudio.captions import Transcript, Word
    long_words = []
    base_text = (
        "Hey everyone welcome back to the channel today we are talking about "
        "a huge mistake that almost every beginner makes when they start coding "
        "and it costs them literally hours of wasted time every single week "
        "the mistake is trying to memorize syntax instead of understanding patterns "
        "here is the thing syntax changes but patterns are forever "
        "so let me show you the three patterns that will change everything "
        "first pattern is the loop pattern you see it everywhere "
        "second is the map pattern transform data without mutating "
        "third is the reduce pattern boil it down to one value "
        "once you see these three patterns you will recognize them in every codebase "
        "this insight alone saved me ten hours a week and it will save you too "
        "grab the free pattern cheat sheet in the description and level up fast"
    ).split()
    for i, word in enumerate(base_text):
        start = i * 400 + 100
        end = start + 300
        long_words.append(Word(text=word, start_ms=start, end_ms=end))

    long_tx = Transcript(
        media_asset_id="demo_vid_001",
        language="en",
        words=long_words,
        text=" ".join(base_text),
    )

    print_sub(f"Analyzing {long_tx.duration_ms/1000:.0f}s transcript for short-form candidates...")
    candidates = generate_candidates(
        source_timeline_id=tl.id,
        tx=long_tx,
        llm=MockLLM(),
        target_aspect=AspectRatio.PORTRAIT_9_16,
        max_candidates=5,
    )

    print_sub(f"Top {len(candidates)} Clip Candidates")
    for i, c in enumerate(candidates):
        dur = (c.end_ms - c.start_ms) / 1000
        print(f"  #{i+1} | Score: {c.score:.1f}/100 | {c.start_ms/1000:.1f}-{c.end_ms/1000:.1f}s ({dur:.1f}s)")
        print(f"       Hook: \"{c.hook_line[:60]}...\"")
        print(f"       Reason: {c.reason}")
        print(f"       Complete: {c.completeness.ok} (start_ok={c.completeness.starts_on_boundary}, "
              f"end_ok={c.completeness.ends_on_boundary})")
        if c.hook_rating:
            print(f"       Hook Rating: {c.hook_rating.total}/100 "
                  f"(C:{c.hook_rating.sub_of('curiosity'):.0f} "
                  f"Cl:{c.hook_rating.sub_of('clarity'):.0f} "
                  f"P:{c.hook_rating.sub_of('promise'):.0f} "
                  f"Pa:{c.hook_rating.sub_of('pacing'):.0f})")
        if c.hook_rating and c.hook_rating.rewrites:
            for r in c.hook_rating.rewrites[:2]:
                print(f"         → {r.kind}: {r.text}")

    # =========================================================================
    # 6. HOOK RATING & OPTIMIZATION
    # =========================================================================
    print_header("6. HOOK RATING & REWRITES")

    # Rate the hook of the first candidate (or the main transcript)
    print_sub("Rating hook of main A-roll transcript...")
    rating = rate_hook(tx, MockLLM(), video_cuts_in_3s=1, audio_onset_db=-18)

    print(f"  Total Hook Score: {rating.total}/100")
    print_sub("Sub-scores (0-25 each)")
    for s in rating.sub:
        bar = "█" * int(s.score) + "░" * (25 - int(s.score))
        print(f"  {s.criterion.value:12s}: {s.score:4.1f}  {bar}  {s.notes}")

    print_sub("Weak Spots")
    for w in rating.weak_spots:
        print(f"  ⚠ {w}")

    print_sub("AI-Generated Rewrites")
    for r in rating.rewrites:
        print(f"  [{r.kind.upper():8s}] {r.text}")
        print(f"              Rationale: {r.rationale}")

    # =========================================================================
    # 7. CONFORM TIMELINE FOR RENDER
    # =========================================================================
    print_header("7. CONFORM & RENDER PREP")

    conformed = conform_timeline(tl)
    print(f"Conformed {len(conformed)} clips for render:")
    for c in conformed:
        clip = c.clip
        track_type = next((t.type.value for t in tl.tracks if t.id == clip.track_id), "?")
        print(f"  {clip.id[:12]:12s} | {track_type:8s} | "
              f"tl:{c.tl_start:8.0f}-{c.tl_end:8.0f}ms | "
              f"src:{c.src_start:8.0f}-{c.src_end:8.0f}ms | "
              f"dur_tl:{c.duration_tl:7.0f}ms", end="")
        if not clip.transform.is_identity():
            zoom_start = c.transform_at.get(int(c.tl_start), (0,0,1,0))[2]
            print(f" | zoom:{zoom_start:.2f}x", end="")
        print()

    # Ducking envelope
    print_sub("Music Ducking Envelope")
    env = tl.tracks_of(TrackType.MUSIC)
    if env and tl.tracks_of(TrackType.VOICEOVER):
        duck_env = tl.tracks_of(TrackType.MUSIC)[0]  # compute_ducking_envelope called internally
        print(f"  Music track has ducking: thresh={env[0].duck_threshold_db}dB, "
              f"depth={env[0].duck_depth_db}dB, attack={env[0].duck_attack_ms}ms, "
              f"release={env[0].duck_release_ms}ms")

    # =========================================================================
    # 8. EXPORT SUMMARY
    # =========================================================================
    print_header("8. EXPORT SUMMARY")

    print(f"Project: {tl.name}")
    print(f"Duration: {tl.duration_ms/1000:.1f}s")
    print(f"Tracks: {len(tl.tracks)}")
    print(f"Clips: {len(tl.all_clips())}")
    print(f"Caption Sets: {len(tl.captions)}")
    print(f"Narration Scenes: {len(narration.scenes)}")
    print(f"Clip Candidates: {len(candidates)}")
    print(f"Hook Rating: {rating.total}/100")

    print("\n" + "="*60)
    print("  ✅ DEMO COMPLETE — All systems operational")
    print("="*60)
    print("\nNext steps:")
    print("  1. Replace MockASR with FasterWhisperASR for real transcripts")
    print("  2. Replace MockLLM with OpenAILLM for real AI generation")
    print("  3. Replace MockTTS with EdgeTTS/ElevenLabsTTS for real voiceover")
    print("  4. Run `uvicorn vstudio.api:app --reload` for REST API")
    print("  5. Build FFmpeg filter_complex from conformed clips for render")


if __name__ == "__main__":
    main()