"""Integration tests for the vstudio engine."""

import pytest

from vstudio.models import (
    Timeline,
    AspectRatio,
    TrackType,
    MediaRef,
    Clip,
    CaptionStyle,
    CaptionAnim,
    TextCase,
    Script,
    Beat,
    BeatIntent,
    Word,
    Transcript,
    Speaker,
)
from vstudio.timeline import (
    ensure_default_tracks,
    add_media,
    ripple_trim_head,
    ripple_trim_tail,
    split_at,
    set_speed,
    set_transform_keyframe,
    conform_timeline,
    compute_ducking_envelope,
)
from vstudio.time import SpeedProfile, SpeedKey, retime_word
from vstudio.captions import (
    chunk_transcript,
    generate_captions,
    CaptionStyle,
    MockASR,
    normalize_transcript,
)
from vstudio.narrator import script_to_narration, MockLLM, MockTTS
from vstudio.clipper import generate_candidates, segment_transcript
from vstudio.hooks import rate_hook, extract_hook_features


# --------------------------------------------------------------------------- #
# Fixtures
# --------------------------------------------------------------------------- #

@pytest.fixture
def timeline():
    tl = Timeline(name="Test", aspect=AspectRatio.PORTRAIT_9_16, fps=30.0)
    ensure_default_tracks(tl)
    return tl


@pytest.fixture
def media_ref():
    return MediaRef(
        asset_id="test_vid",
        path="test.mp4",
        media_type="video",
        duration_ms=30_000,
        width=1920,
        height=1080,
        fps=30.0,
    )


@pytest.fixture
def transcript():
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
        media_asset_id="test_vid",
        language="en",
        words=words,
        text="Hey there this is a test caption system",
    )


# --------------------------------------------------------------------------- #
# Timeline Tests
# --------------------------------------------------------------------------- #

def test_add_media_creates_clip(timeline, media_ref):
    clip = add_media(timeline, media_ref, TrackType.AROLL, at_ms=0)
    assert clip.track_id == timeline.tracks_of(TrackType.AROLL)[0].id
    assert clip.start_ms == 0
    assert clip.duration_src_ms == 30_000


def test_ripple_trim_head_pushes_later_clips(timeline, media_ref):
    clip1 = add_media(timeline, media_ref, TrackType.AROLL, at_ms=0, duration_src_ms=10_000)
    clip2 = add_media(timeline, media_ref, TrackType.AROLL, at_ms=10_000, duration_src_ms=10_000)

    original_start2 = clip2.start_ms
    ripple_trim_head(timeline, clip1.id, 2_000)  # trim 2s from head of clip1

    assert clip1.src_in_ms == 2_000
    assert clip2.start_ms == original_start2 + (clip1.timeline_duration_ms - 10_000)


def test_split_at_creates_right_clip(timeline, media_ref):
    clip = add_media(timeline, media_ref, TrackType.AROLL, at_ms=0, duration_src_ms=10_000)
    right = split_at(timeline, clip.id, 5_000)

    assert right.track_id == clip.track_id
    assert right.start_ms == 5_000
    assert right.src_in_ms > clip.src_in_ms
    assert len(timeline.tracks_of(TrackType.AROLL)[0].clips) == 2


def test_speed_profile_constant(timeline, media_ref):
    clip = add_media(timeline, media_ref, TrackType.AROLL, at_ms=0, duration_src_ms=10_000)
    set_speed(clip, [SpeedKey(t=0, speed=2.0), SpeedKey(t=10_000, speed=2.0)])

    assert abs(clip.timeline_duration_ms - 5_000) < 1.0


def test_speed_ramp(timeline, media_ref):
    clip = add_media(timeline, media_ref, TrackType.AROLL, at_ms=0, duration_src_ms=10_000)
    set_speed(clip, [
        SpeedKey(t=0, speed=1.0),
        SpeedKey(t=5_000, speed=2.0),
        SpeedKey(t=10_000, speed=1.0),
    ])

    # Timeline duration should be less than 10s due to speedup in middle
    assert clip.timeline_duration_ms < 10_000
    assert clip.timeline_duration_ms > 5_000


def test_transform_keyframes(timeline, media_ref):
    clip = add_media(timeline, media_ref, TrackType.AROLL, at_ms=0, duration_src_ms=10_000)
    set_transform_keyframe(clip, "zoom", 0, 1.0)
    set_transform_keyframe(clip, "zoom", 5_000, 2.0)
    set_transform_keyframe(clip, "zoom", 10_000, 1.0)

    prof = SpeedProfile([SpeedKey(0, 1.0), SpeedKey(10_000, 1.0)], 10_000)
    conformed = conform_timeline(timeline)
    assert len(conformed) == 1
    cc = conformed[0]
    # Check zoom at start, middle, end (source time 0, 5000, 10000)
    assert abs(cc.transform_at[cc.tl_start][2] - 1.0) < 0.01
    assert abs(cc.transform_at[cc.tl_start + 5000][2] - 2.0) < 0.01


def test_conform_timeline_returns_ordered_clips(timeline, media_ref):
    add_media(timeline, media_ref, TrackType.AROLL, at_ms=10_000, duration_src_ms=5_000)
    add_media(timeline, media_ref, TrackType.AROLL, at_ms=0, duration_src_ms=5_000)
    add_media(timeline, media_ref, TrackType.BROLL, at_ms=2_000, duration_src_ms=3_000)

    conformed = conform_timeline(timeline)
    assert len(conformed) == 3
    # Sorted by tl_start then track_id
    assert conformed[0].tl_start == 0
    assert conformed[1].tl_start == 2_000
    assert conformed[2].tl_start == 10_000


def test_ducking_envelope(timeline, media_ref):
    # Add voiceover and music
    vo_clip = add_media(timeline, MediaRef(asset_id="vo", path="vo.wav", media_type="audio", duration_ms=10_000), TrackType.VOICEOVER, at_ms=1_000)
    music_clip = add_media(timeline, MediaRef(asset_id="music", path="music.mp3", media_type="audio", duration_ms=20_000), TrackType.MUSIC, at_ms=0)

    timeline.tracks_of(TrackType.MUSIC)[0].duck_threshold_db = -25
    timeline.tracks_of(TrackType.MUSIC)[0].duck_depth_db = -12
    timeline.tracks_of(TrackType.MUSIC)[0].duck_attack_ms = 200
    timeline.tracks_of(TrackType.MUSIC)[0].duck_release_ms = 800

    env = compute_ducking_envelope(timeline, fps=30.0)
    assert len(env) > 0
    # Gain should be 1.0 before VO starts
    assert env[0][1] == 1.0
    # Gain should drop during VO
    vo_frame = int(1_000 / (1000/30))
    assert env[vo_frame][1] < 1.0


# --------------------------------------------------------------------------- #
# Time Tests
# --------------------------------------------------------------------------- #

def test_speed_profile_constant_duration():
    prof = SpeedProfile.constant(10_000, 2.0)
    assert abs(prof.timeline_duration() - 5_000) < 0.01


def test_speed_profile_linear_ramp():
    prof = SpeedProfile([SpeedKey(0, 1.0), SpeedKey(10_000, 2.0)], 10_000)
    dur = prof.timeline_duration()
    # ∫ ds/(1 + s/10000) = 10000 * ln(2) ≈ 6931
    assert abs(dur - 6931.47) < 1.0


def test_source_to_timeline_roundtrip():
    prof = SpeedProfile([SpeedKey(0, 1.0), SpeedKey(5_000, 2.0), SpeedKey(10_000, 1.0)], 10_000)
    for s in [0, 1000, 2500, 5000, 7500, 10000]:
        t = prof.source_to_timeline(s)
        s2 = prof.timeline_to_source(t)
        assert abs(s - s2) < 0.1


def test_retime_word():
    prof = SpeedProfile.constant(10_000, 2.0)  # 2x speed
    word = Word(text="test", start_ms=2_000, end_ms=3_000)
    result = retime_word("test", 2_000, 3_000, 0, prof, 1_000)
    assert result is not None
    _, tl_s, tl_e = result
    # Word at source 2000-3000 maps to timeline 1000-1500 (2x speed)
    # Plus clip timeline start of 1000
    assert abs(tl_s - 2_000) < 1
    assert abs(tl_e - 2_500) < 1


# --------------------------------------------------------------------------- #
# Caption Tests
# --------------------------------------------------------------------------- #

def test_chunk_transcript_respects_max_words(transcript):
    style = CaptionStyle(name="Test", max_words_per_line=3, anim=CaptionAnim.KARAOKE)
    chunks = chunk_transcript(transcript, style)
    assert all(len(c.word_indices) <= 3 for c in chunks)


def test_chunk_transcript_respects_pause(transcript):
    # Add a long pause after "this"
    transcript.words[2].end_ms = 1000
    transcript.words[3].start_ms = 2000  # 1000ms pause

    style = CaptionStyle(name="Test", max_words_per_line=10, anim=CaptionAnim.KARAOKE)
    chunks = chunk_transcript(transcript, style, pause_threshold_ms=500)
    # Should split at the pause
    assert len(chunks) >= 2


def test_normalize_transcript_applies_custom_dict(transcript):
    from vstudio.captions import CUSTOM_DICT
    CUSTOM_DICT["test"] = "TEST"
    normalized = normalize_transcript(transcript)
    assert any(w.text == "TEST" for w in normalized.words)
    CUSTOM_DICT.clear()


def test_generate_captions_returns_transcript_and_capset(transcript):
    style = CaptionStyle(name="Karaoke", anim=CaptionAnim.KARAOKE)
    tx, capset = generate_captions("dummy.mp4", style, asr=MockASR())
    assert tx.words
    assert capset.lines
    assert capset.transcript_id == tx.id


# --------------------------------------------------------------------------- #
# Narrator Tests
# --------------------------------------------------------------------------- #

def test_script_to_narration_returns_narration_with_scenes():
    script = Script(title="Test", beats=[
        Beat(intent=BeatIntent.HOOK, text="Stop this mistake."),
        Beat(intent=BeatIntent.BODY, text="Here is the fix."),
        Beat(intent=BeatIntent.CTA, text="Try it now."),
    ])
    narration = script_to_narration(script, "en-US-AriaNeural", MockLLM(), MockTTS(), MockASR(), "./out")
    assert narration.scenes
    assert len(narration.scenes) == 3
    assert narration.vo_asset_id
    assert narration.transcript_id
    assert narration.total_ms > 0


# --------------------------------------------------------------------------- #
# Clipper Tests
# --------------------------------------------------------------------------- #

def test_segment_transcript_creates_segments(transcript):
    segs = segment_transcript(transcript, max_segment_ms=10_000, min_segment_ms=1_000)
    assert len(segs) >= 1
    for s in segs:
        assert s.end_ms > s.start_ms
        assert s.words


def test_generate_candidates_returns_ranked_clips(transcript):
    cands = generate_candidates("tl_1", transcript, MockLLM(), max_candidates=3)
    assert len(cands) <= 3
    for c in cands:
        assert 0 <= c.score <= 100
        assert c.completeness.ok or c.score < 100  # penalized if not complete
        assert c.hook_rating is not None


# --------------------------------------------------------------------------- #
# Hook Rating Tests
# --------------------------------------------------------------------------- #

def test_extract_hook_features(transcript):
    feats = extract_hook_features(transcript, video_cuts_in_3s=1, audio_onset_db=-20)
    assert feats.first_silence_ms == 100
    assert feats.first_3s_words == 8
    assert feats.cut_count_3s == 1
    assert feats.audio_onset_db == -20


def test_rate_hook_returns_structured_score(transcript):
    rating = rate_hook(transcript, MockLLM(), video_cuts_in_3s=0, audio_onset_db=-20)
    assert 0 <= rating.total <= 100
    assert len(rating.sub) == 4
    assert all(0 <= s.score <= 25 for s in rating.sub)
    assert rating.features.first_3s_words == 8
    assert rating.rewrites  # MockLLM returns rewrites


# --------------------------------------------------------------------------- #
# Integration Test: Full Pipeline
# --------------------------------------------------------------------------- #

def test_full_pipeline_create_edit_caption_narrate_clip():
    """End-to-end: project -> add media -> captions -> narration -> clip candidates -> hook rate."""
    # 1. Project
    tl = Timeline(name="Integration Test", aspect=AspectRatio.PORTRAIT_9_16)
    ensure_default_tracks(tl)

    # 2. Add media
    media = MediaRef(asset_id="vid1", path="input.mp4", media_type="video", duration_ms=60_000, width=1920, height=1080)
    add_media(tl, media, TrackType.AROLL, at_ms=0)

    # 3. Captions
    style = CaptionStyle(name="Karaoke", anim=CaptionAnim.KARAOKE, highlight_color="#FFD60A")
    tx, capset = generate_captions("input.mp4", style, asr=MockASR())
    tl.captions.append(capset)

    # 4. Narration
    script = Script(title="Test Script", beats=[
        Beat(intent=BeatIntent.HOOK, text="Stop making this beginner mistake."),
        Beat(intent=BeatIntent.SETUP, text="It costs you hours every week."),
        Beat(intent=BeatIntent.BODY, text="Here is the three-step fix."),
        Beat(intent=BeatIntent.PAYOFF, text="You will save 10 hours a week."),
        Beat(intent=BeatIntent.CTA, text="Try it today."),
    ])
    narration = script_to_narration(script, "en-US-AriaNeural", MockLLM(), MockTTS(), MockASR(), "./out")
    # VO clip is added to timeline inside script_to_narration

    # 5. Clip candidates
    cands = generate_candidates(tl.id, tx, MockLLM(), max_candidates=3)
    assert len(cands) > 0

    # 6. Hook rating
    rating = rate_hook(tx, MockLLM())
    assert rating.total >= 0

    # 7. Conform for render
    conformed = conform_timeline(tl)
    assert len(conformed) >= 2  # A-roll + VO at minimum


if __name__ == "__main__":
    pytest.main([__file__, "-v"])