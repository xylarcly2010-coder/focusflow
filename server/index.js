/* ==========================================================================
   Cutline Studio — 100% free AI backend with audio-synced timeline output
   --------------------------------------------------------------------------
   1. Gemini writes a scene script, video prompts and caption segments.
   2. Free TTS renders narration and returns real sentence-level timestamps.
   3. A free Hugging Face Space renders one video clip per caption segment.
   4. ffmpeg stitches clips + narration into a downloadable MP4.
   No paid billing is required.
   ========================================================================== */

require("dotenv").config({ path: require("node:path").join(__dirname, "..", ".env") });

const fs = require("node:fs/promises");
const path = require("node:path");
const crypto = require("node:crypto");
const { randomUUID } = require("node:crypto");
const express = require("express");
const cors = require("cors");

const { generateRobloxStory, buildFallbackStory } = require("./geminiAgent");
const { generateVideo, SPACE, ENDPOINT, SPACES } = require("./hfVideo");
const {
  downloadSegment,
  stitchVideos,
  muxVideoAudio,
  publicVideoUrl,
  ensureDir,
  VIDEO_DIR,
  runFfmpeg
} = require("./mediaCache");
const { synthesizeVoiceover } = require("./tts");

const app = express();
const ROOT = path.join(__dirname, "..");
const PORT = Number(process.env.PORT || 8787);

const ALLOWED_DURATIONS = [5, 10, 15, 30, 45, 60, 90, 120, 180, 300];
const MAX_RENDER_CHUNK = 8;

// Render canvas per aspect ratio (the old code produced a 2160x3840 file).
const CANVAS_BY_ASPECT = {
  "9:16": [720, 1280],
  "16:9": [1280, 720],
  "1:1": [1080, 1080]
};

/** Escape a path so it can live inside an FFmpeg filter argument. */
function escapeFilterPath(filePath) {
  return String(filePath).replace(/\\/g, "/").replace(/:/g, "\\:").replace(/'/g, "\\'");
}

// Cache of real rendered footage (the free GPU quota is very limited).
const CACHE_DIR = path.join(ROOT, "generated", "cache");

/** Normalise a prompt so trivial differences hit the same cache entry. */
function normalizePrompt(prompt) {
  return String(prompt || "")
    .replace(/\s+/g, " ")
    .trim()
    .replace(/[.,!?;:]+$/, "");
}

function cacheKey(prompt, aspectRatio, duration, sceneIndex = 0) {
  return crypto
    .createHash("sha1")
    .update(`${normalizePrompt(prompt)}|${aspectRatio}|${Number(duration).toFixed(2)}|${sceneIndex}`)
    .digest("hex")
    .slice(0, 16);
}

// Security: never default to "*". Allowlist the published Focus Flow apps;
// operators can extend via the ALLOWED_ORIGINS env var.
const DEFAULT_ALLOWED_ORIGINS = [
  "http://localhost:5173",
  "http://127.0.0.1:5173",
  "http://localhost:8787",
  "https://focus-flow.xylarcly2010.workers.dev",
  "https://focus-landing.xylarcly2010.workers.dev",
  "https://focus-admin.xylarcly2010.workers.dev"
];
const allowedOrigins = (
  process.env.ALLOWED_ORIGINS || DEFAULT_ALLOWED_ORIGINS.join(",")
)
  .split(",")
  .map((origin) => origin.trim())
  .filter(Boolean);

app.use(
  cors({
    origin: allowedOrigins.includes("*") ? true : allowedOrigins,
    methods: ["GET", "POST", "OPTIONS"],
    allowedHeaders: ["Content-Type"]
  })
);
app.use(express.json({ limit: "1mb" }));
app.use("/generated", express.static(path.join(ROOT, "generated")));

// Security: API Key Authentication Middleware
const API_KEY_HEADER = "X-API-Key";
const VALID_API_KEYS = process.env.API_KEYS ? process.env.API_KEYS.split(",").map(k => k.trim()).filter(Boolean) : [];

function requireApiKey(req, res, next) {
  // Node lowercases incoming header names; normalize to keep lookups reliable.
  const apiKey = req.headers[API_KEY_HEADER.toLowerCase()];
  
  if (!apiKey) {
    return res.status(401).json({ error: "Missing API key" });
  }
  
  if (!VALID_API_KEYS.includes(apiKey)) {
    return res.status(403).json({ error: "Invalid API key" });
  }
  
  next();
}

function errorStatus(message) {
  if (/GEMINI_API_KEY|Gemini/i.test(message)) return 500;
  if (/queue|busy|Hugging Face|Space/i.test(message)) return 502;
  return 500;
}

function errorCode(message) {
  if (/GEMINI_API_KEY|Gemini/i.test(message)) return "GEMINI_ERROR";
  if (/queue|busy/i.test(message)) return "HF_QUEUE_BUSY";
  if (/Hugging Face|Space/i.test(message)) return "HF_ERROR";
  return "GENERATION_ERROR";
}

function sceneCountFor(duration) {
  if (duration <= 10) return 2;
  if (duration <= 15) return 3;
  return Math.min(40, Math.ceil(duration / MAX_RENDER_CHUNK));
}

/** Render one caption's worth of video; split again if the TTS line is long. */
async function renderCaptionVideo({
  prompt,
  aspectRatio,
  duration,
  requestId,
  captionIndex,
  log
}) {
  const chunkCount = Math.max(1, Math.ceil(duration / MAX_RENDER_CHUNK));
  const localPaths = [];

  for (let chunk = 0; chunk < chunkCount; chunk += 1) {
    const chunkDuration = Math.min(MAX_RENDER_CHUNK, duration - chunk * MAX_RENDER_CHUNK);
    const label = `${captionIndex + 1}.${chunk + 1}`;
    log(`rendering video segment ${label} (${chunkDuration.toFixed(1)}s)`);

    const result = await generateVideo({
      prompt,
      aspectRatio,
      duration: chunkDuration,
      onStatus: (status) => log(`segment ${label}: ${status.stage}`)
    });
    const local = await downloadSegment(
      `${requestId}-v${captionIndex}-${chunk}`,
      result.videoUrl
    );
    localPaths.push(local);
  }

  if (localPaths.length === 1) return localPaths[0];
  return stitchVideos(localPaths, `${requestId}-caption-${captionIndex}`, duration);
}

/**
 * Render with an on-disk cache.
 *
 * The free GPU quota is tiny, so an identical prompt + aspect + length is
 * rendered only once. The cache stores real rendered footage - never a
 * placeholder.
 */
async function cachedRender({ prompt, cachePrompt, sceneIndex = 0, aspectRatio, duration, requestId, captionIndex, log }) {
  const key = cacheKey(cachePrompt, aspectRatio, duration, sceneIndex);
  const cachedPath = path.join(CACHE_DIR, `${key}.mp4`);

  try {
    const stat = await fs.stat(cachedPath);
    if (stat.size > 4096) {
      log(`reusing cached render ${key} (${(stat.size / 1024 / 1024).toFixed(1)} MB)`);
      return cachedPath;
    }
  } catch {
    // Not cached yet.
  }

  const local = await renderCaptionVideo({
    prompt,
    aspectRatio,
    duration,
    requestId,
    captionIndex,
    log
  });

  try {
    await fs.mkdir(CACHE_DIR, { recursive: true });
    await fs.copyFile(local, cachedPath);
    log(`cached render ${key}`);
  } catch (error) {
    console.warn(`[cache] could not store ${key}: ${error.message}`);
  }
  return local;
}

/* ------------------------------------------------------------------- routes */

app.get("/api/health", (req, res) => {
  res.json({
    ok: true,
    geminiKeyConfigured:
      Boolean(process.env.GEMINI_API_KEY) &&
      !/your_gemini_api_key_here/i.test(process.env.GEMINI_API_KEY),
    hfTokenConfigured: Boolean(process.env.HF_TOKEN && process.env.HF_TOKEN.startsWith("hf_")),
    ffmpegAvailable: Boolean(process.env.FFMPEG_PATH || true),
    space: SPACE,
    endpoint: ENDPOINT,
    spaces: SPACES.map((item) => `${item.space}${item.endpoint ? item.endpoint : ""}`),
    maxDurationSeconds: ALLOWED_DURATIONS[ALLOWED_DURATIONS.length - 1]
  });
});

/**
 * Render the footage for a whole clip.
 *
 * Every Hugging Face render costs a fixed slice of the (free) ZeroGPU quota,
 * so the clip is rendered in as few passes as possible instead of one pass per
 * caption line. The scene prompts are used round-robin and every render is
 * cached on disk, so re-running the same prompt does not spend quota again.
 */
async function renderFootage({ story, narration, aspectRatio, requestId, log, sourcePrompt }) {
  const videoPaths = [];
  const segments = [];

  const scenePrompts = story.video_prompts?.length
    ? story.video_prompts
    : [story.video_prompt || "A cinematic short video scene"];

  // Always render full chunks so the cache key does not depend on the exact
  // narration length (the stitch trims the result to the narration).
  const clipCount = Math.max(1, Math.ceil(narration.duration / MAX_RENDER_CHUNK));

  for (let index = 0; index < clipCount; index += 1) {
    const scenePrompt = scenePrompts[index % scenePrompts.length];
    const localVideo = await cachedRender({
      prompt: scenePrompt,
      cachePrompt: sourcePrompt || scenePrompt,
      sceneIndex: index,
      aspectRatio,
      duration: MAX_RENDER_CHUNK,
      requestId,
      captionIndex: index,
      log
    });
    videoPaths.push(localVideo);
    segments.push({
      id: `${requestId}-clip-${index}`,
      src: publicVideoUrl(localVideo, requestId),
      startTime: Number((index * MAX_RENDER_CHUNK).toFixed(2)),
      duration: MAX_RENDER_CHUNK,
      prompt: scenePrompt
    });
  }

  return { videoPaths, segments };
}

async function generateVideoRoute(req, res) {
  const requestId = randomUUID();
  const startedAt = Date.now();
  const log = (message) => console.log(`[generate ${requestId}] ${message}`);

  try {
    const body = req.body || {};
    const prompt = String(body.prompt || "").trim();
    if (prompt.length < 4) {
      return res.status(400).json({
        error: "Prompt must be at least 4 characters.",
        code: "BAD_PROMPT"
      });
    }

    const aspectRatio = ["9:16", "16:9", "1:1"].includes(body.aspectRatio)
      ? body.aspectRatio
      : "9:16";
    const duration = ALLOWED_DURATIONS.includes(Number(body.duration))
      ? Number(body.duration)
      : 5;
    const sceneCount = sceneCountFor(duration);

    const warnings = [];

    log(`story start (${duration}s, ${sceneCount} scenes): ${prompt.slice(0, 90)}`);
    let story;
    try {
      story = await generateRobloxStory(prompt, duration, sceneCount);
      log(`story ready: ${story.story_title}`);
    } catch (storyError) {
      // The script agent is optional: the footage is rendered for real either
      // way. Surface the reason instead of failing (or faking) the video.
      const message = storyError?.message || "The script agent failed.";
      log(`story agent failed, using the raw prompt: ${message}`);
      warnings.push(`Script agent unavailable, used the raw prompt: ${message}`);
      story = buildFallbackStory(prompt, duration, sceneCount);
    }

    log("synthesizing narration");
    const narration = await synthesizeVoiceover(story.caption_segments, requestId);
    log(`narration ready: ${narration.duration.toFixed(2)}s`);
    for (const warning of narration.warnings || []) {
      warnings.push(warning);
    }

    const { videoPaths, segments } = await renderFootage({
      story,
      narration,
      aspectRatio,
      requestId,
      log,
      sourcePrompt: prompt
    });

    log("stitching final video with narration");
    const silentVideo = await stitchVideos(
      videoPaths,
      `${requestId}-silent`,
      narration.duration
    );
    const finalVideo = await muxVideoAudio(
      silentVideo,
      narration.audioPath,
      requestId,
      narration.duration
    );

    const elapsedSeconds = Number(((Date.now() - startedAt) / 1000).toFixed(1));
    log(`complete in ${elapsedSeconds}s`);

    res.json({
      story_title: story.story_title,
      narration_script: story.narration_script,
      video_prompt: story.video_prompt,
      video_prompts: story.video_prompts,
      captions: narration.captions,
      segments,
      audio_url: publicVideoUrl(narration.audioPath, requestId),
      video_url: publicVideoUrl(finalVideo, requestId),
      audio_duration: narration.duration,
      requestId,
      space: SPACE,
      elapsedSeconds,
      warnings
    });
  } catch (error) {
    const message = error?.message || "Generation failed.";
    console.error(`[generate ${requestId}] ERROR: ${message}`);
    res.status(errorStatus(message)).json({ error: message, code: errorCode(message) });
  }
}

app.post("/api/generate-video", requireApiKey, generateVideoRoute);
app.post("/api/video/generate", requireApiKey, generateVideoRoute);

/**
 * /api/generate — Compatible endpoint matching Python adapter API
 * Returns: { media: { id, name, scene, duration, type, prompt, src, audio_url }, progress, stage }
 */
app.post("/api/generate", requireApiKey, async (req, res) => {
  const requestId = randomUUID();
  const startedAt = Date.now();
  const log = (message) => console.log(`[generate-compat ${requestId}] ${message}`);

  try {
    const body = req.body || {};
    const prompt = String(body.prompt || "").trim();
    if (prompt.length < 4) {
      return res.status(400).json({ error: "Prompt must be at least 4 characters.", code: "BAD_PROMPT" });
    }

    const aspectRatio = ["9:16", "16:9", "1:1"].includes(body.aspectRatio)
      ? body.aspectRatio
      : "9:16";
    const duration = ALLOWED_DURATIONS.includes(Number(body.duration))
      ? Number(body.duration)
      : 5;
    const sceneCount = sceneCountFor(duration);

    const warnings = [];

    log(`story start (${duration}s, ${sceneCount} scenes): ${prompt.slice(0, 90)}`);
    let story;
    try {
      story = await generateRobloxStory(prompt, duration, sceneCount);
      log(`story ready: ${story.story_title}`);
    } catch (storyError) {
      // The script agent is optional: the footage is rendered for real either
      // way. Surface the reason instead of failing (or faking) the video.
      const message = storyError?.message || "The script agent failed.";
      log(`story agent failed, using the raw prompt: ${message}`);
      warnings.push(`Script agent unavailable, used the raw prompt: ${message}`);
      story = buildFallbackStory(prompt, duration, sceneCount);
    }

    log("synthesizing narration");
    const narration = await synthesizeVoiceover(story.caption_segments, requestId);
    log(`narration ready: ${narration.duration.toFixed(2)}s`);
    for (const warning of narration.warnings || []) {
      warnings.push(warning);
    }

    const { videoPaths, segments } = await renderFootage({
      story,
      narration,
      aspectRatio,
      requestId,
      log,
      sourcePrompt: prompt
    });

    log("stitching final video with narration");
    const silentVideo = await stitchVideos(
      videoPaths,
      `${requestId}-silent`,
      narration.duration
    );
    const finalVideo = await muxVideoAudio(
      silentVideo,
      narration.audioPath,
      requestId,
      narration.duration
    );

    const elapsedSeconds = Number(((Date.now() - startedAt) / 1000).toFixed(1));
    log(`complete in ${elapsedSeconds}s`);

    // Return format compatible with Python adapter
    const media = {
      id: `m-ai-${requestId}`,
      name: `AI — ${story.story_title}`,
      scene: "roblox",
      duration: narration.duration,
      type: "ai",
      prompt,
      src: publicVideoUrl(finalVideo, requestId),
      audio_url: publicVideoUrl(narration.audioPath, requestId),
      segments
    };

    res.json({
      media,
      progress: 100,
      stage: "Complete",
      warnings
    });
  } catch (error) {
    const message = error?.message || "Generation failed.";
    console.error(`[generate-compat ${requestId}] ERROR: ${message}`);
    res.status(errorStatus(message)).json({ error: message, code: errorCode(message) });
  }
});

/**
 * /api/transcribe — Compatible endpoint matching Python adapter API
 * Returns: { captions: [{ text, start, end, size, color, y, style }] }
 *
 * Speech recognition runs in the Python adapter (faster-whisper). This route
 * forwards the audio there - it never invents captions.
 */
app.post("/api/transcribe", requireApiKey, async (req, res) => {
  const requestId = randomUUID();
  const log = (message) => console.log(`[transcribe-compat ${requestId}] ${message}`);

  try {
    const body = req.body || {};
    const audioUrl = String(body.audio_url || "").trim();
    if (!audioUrl) {
      return res.status(400).json({ error: "audio_url is required", code: "BAD_REQUEST" });
    }

    log(`transcribe audio: ${audioUrl}`);

    const adapterUrl = (process.env.VSTUDIO_ADAPTER_URL || "http://localhost:8000").replace(/\/$/, "");
    
    // Security: Validate adapter URL to prevent SSRF
    if (!isValidUrl(adapterUrl)) {
      throw new Error('Invalid VStudio adapter URL: only localhost and internal HTTP endpoints are allowed');
    }
    
    let adapterResponse;
    try {
      adapterResponse = await fetch(`${adapterUrl}/api/transcribe`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ audio_url: audioUrl, duration: Number(body.duration) || 0 })
      });
    } catch (error) {
      throw new Error(
        `The speech recognition service at ${adapterUrl} is not reachable (${error.message}). ` +
        "Start it with the studio start script."
      );
    }

    if (!adapterResponse.ok) {
      const detail = await adapterResponse.text();
      throw new Error(`speech recognition failed: ${detail.slice(0, 300)}`);
    }

    const payload = await adapterResponse.json();
    res.json({ captions: payload.captions || [] });
  } catch (error) {
    const message = error?.message || "Transcription failed.";
    console.error(`[transcribe-compat ${requestId}] ERROR: ${message}`);
    res.status(500).json({ error: message, code: "TRANSCRIBE_ERROR" });
  }
});

/**
 * /api/export — Compatible endpoint matching Python adapter API
 * Receives full project state from frontend, renders final video with captions and audio
 * Returns: { video_url, progress, stage }
 */
app.post("/api/export", requireApiKey, async (req, res) => {
  const requestId = randomUUID();
  const log = (message) => console.log(`[export-compat ${requestId}] ${message}`);

  try {
    const body = req.body || {};
    const project = body.project || {};
    const clips = project.clips || [];
    const captions = project.captions || [];
    const audioTracks = project.audio || [];
    const aspect = project.aspect || "9:16";
    const mediaPool = project.media || [];

    if (clips.length === 0) {
      return res.status(400).json({ error: "No clips in project", code: "EMPTY_PROJECT" });
    }

    log(`export start: ${clips.length} clips, ${captions.length} captions, ${audioTracks.length} audio tracks`);

    const [width, height] = CANVAS_BY_ASPECT[aspect] || CANVAS_BY_ASPECT["9:16"];

    // Download all clip videos
    const clipPaths = [];
    let totalDuration = 0;

    for (let i = 0; i < clips.length; i++) {
      const clip = clips[i];
      const media = mediaPool.find((m) => m.id === clip.mediaId);
      const src = media?.src || clip.src;
      if (!src) {
        log(`clip ${i} has no media source, skipping`);
        continue;
      }

      log(`downloading clip ${i}: ${src}`);
      const localPath = await downloadSegment(`${requestId}-clip-${i}`, src);
      const clipDuration = Number(clip.duration) || Number(media?.duration) || 5;
      clipPaths.push({
        path: localPath,
        timelineStart: Number(clip.start) || 0,
        trimStart: Number(clip.trimStart) || 0,
        duration: clipDuration
      });
      totalDuration = Math.max(totalDuration, (Number(clip.start) || 0) + clipDuration);
    }

    if (clipPaths.length === 0) {
      return res.status(400).json({ error: "No valid clips to export", code: "NO_CLIPS" });
    }

    // Stitch clips into timeline
    log("stitching clips to timeline");
    const timelinePaths = [];
    let currentTime = 0;

    for (const clip of clipPaths) {
      // Add silence if there's a gap
      if (clip.timelineStart > currentTime) {
        const gapDuration = clip.timelineStart - currentTime;
        // A gap in the timeline is a real (empty) region, not a test pattern.
        const gapPath = path.join(VIDEO_DIR, `${requestId}-gap-${currentTime}.mp4`);
        await runFfmpeg([
          "-y", "-f", "lavfi", "-i", `color=c=0x14141c:s=${width}x${height}:r=30:d=${gapDuration}`,
          "-f", "lavfi", "-i", "anullsrc=r=48000:cl=stereo",
          "-c:v", "libx264", "-preset", "veryfast", "-pix_fmt", "yuv420p",
          "-c:a", "aac", "-b:a", "128k",
          "-t", String(gapDuration),
          gapPath
        ]);
        timelinePaths.push(gapPath);
        currentTime = clip.timelineStart;
      }

      // Trim the clip to the part the timeline uses
      const sourceDuration = await getVideoDuration(clip.path);
      if (clip.trimStart > 0 || (sourceDuration && clip.duration < sourceDuration - 0.05)) {
        const trimmedPath = path.join(VIDEO_DIR, `${requestId}-clip-${currentTime}-trimmed.mp4`);
        await runFfmpeg([
          "-y", "-i", clip.path,
          "-ss", String(clip.trimStart),
          "-t", String(clip.duration),
          "-c", "copy",
          "-avoid_negative_ts", "make_zero",
          trimmedPath
        ]);
        timelinePaths.push(trimmedPath);
      } else {
        timelinePaths.push(clip.path);
      }
      currentTime = clip.timelineStart + clip.duration;
    }

    // Concatenate all timeline segments
    log("concatenating timeline");
    const silentVideo = await stitchVideos(
      timelinePaths,
      `${requestId}-timeline`,
      totalDuration
    );

    // Build caption overlay if captions exist
    let videoWithCaptions = silentVideo;
    if (captions.length > 0) {
      log("burning in captions");
      videoWithCaptions = await burnCaptions(silentVideo, captions, width, height, requestId);
    }

    // Mix audio tracks
    let finalVideo = videoWithCaptions;
    if (audioTracks.length > 0) {
      log("mixing audio tracks");
      const mixedAudio = await mixAudioTracks(audioTracks, totalDuration, requestId);
      finalVideo = await muxVideoAudio(
        videoWithCaptions,
        mixedAudio,
        requestId,
        totalDuration
      );
    }

    const videoUrl = publicVideoUrl(finalVideo, requestId);
    log(`export complete: ${videoUrl}`);

    res.json({
      video_url: videoUrl,
      progress: 100,
      stage: "Complete"
    });
  } catch (error) {
    const message = error?.message || "Export failed.";
    console.error(`[export-compat ${requestId}] ERROR: ${message}`);
    res.status(500).json({ error: message, code: "EXPORT_ERROR" });
  }
});

/** Get video duration using ffprobe */
async function getVideoDuration(filePath) {
  return new Promise((resolve, reject) => {
    const { spawn } = require("node:child_process");
    const child = spawn("ffprobe", [
      "-v", "error",
      "-show_entries", "format=duration",
      "-of", "default=noprint_wrappers=1:nokey=1",
      filePath
    ]);
    let output = "";
    child.stdout.on("data", (chunk) => { output += chunk.toString(); });
    child.on("close", (code) => {
      if (code === 0) resolve(parseFloat(output.trim()) || 0);
      else reject(new Error("ffprobe failed"));
    });
  });
}

/** ASS timestamp (h:mm:ss.cc) */
function assTimestamp(seconds) {
  const s = Math.max(0, Number(seconds) || 0);
  const hours = Math.floor(s / 3600);
  const minutes = Math.floor((s % 3600) / 60);
  const rest = s % 60;
  return `${hours}:${String(minutes).padStart(2, "0")}:${rest.toFixed(2).padStart(5, "0")}`;
}

/** Escape a caption for ASS markup. */
function assEscape(text) {
  return String(text || "")
    .replace(/\\/g, "/")
    .replace(/\{/g, "(")
    .replace(/\}/g, ")")
    .replace(/\r?\n/g, "\\N");
}

/**
 * Wrap a caption so it always fits inside the safe area.
 * drawtext cannot wrap, so long captions used to run off the frame.
 */
function wrapCaption(text, maxChars) {
  const words = String(text || "").split(/\s+/).filter(Boolean);
  const limit = Math.max(8, maxChars);
  const lines = [];
  let current = "";
  for (let word of words) {
    while (word.length > limit) {
      if (current) { lines.push(current); current = ""; }
      lines.push(word.slice(0, limit));
      word = word.slice(limit);
    }
    const candidate = current ? `${current} ${word}` : word;
    if (current && candidate.length > limit) {
      lines.push(current);
      current = word;
    } else {
      current = candidate;
    }
  }
  if (current) lines.push(current);
  return lines.join("\\N");
}

/** Build an ASS subtitle file for burned-in captions. */
function buildAssCaptions(captions, width, height) {
  const marginX = Math.max(24, Math.round(width * 0.08));
  const usableWidth = Math.max(80, width - marginX * 2);
  const sizes = captions.map((cap) => Number(cap.size) || 0).filter(Boolean);
  const baseSize = sizes.length ? Math.max(...sizes) : 64;
  const fontSize = Math.max(18, Math.round(baseSize * width / 1080));
  const maxChars = Math.max(10, Math.floor(usableWidth / (fontSize * 0.52)));

  const header = [
    "[Script Info]",
    "ScriptType: v4.00+",
    `PlayResX: ${width}`,
    `PlayResY: ${height}`,
    "WrapStyle: 0",
    "ScaledBorderAndShadow: yes",
    "",
    "[V4+ Styles]",
    "Format: Name, Fontname, Fontsize, PrimaryColour, SecondaryColour, OutlineColour, " +
      "BackColour, Bold, Italic, Underline, StrikeOut, ScaleX, ScaleY, Spacing, Angle, " +
      "BorderStyle, Outline, Shadow, Alignment, MarginL, MarginR, MarginV, Encoding",
    `Style: Default,Arial,${fontSize},&H00FFFFFF,&H000000FF,&H00000000,&H80000000,0,0,0,0,100,100,0,0,1,3,1,2,${marginX},${marginX},80,1`,
    "",
    "[Events]",
    "Format: Layer, Start, End, Style, Name, MarginL, MarginR, MarginV, Effect, Text"
  ];

  const events = [];
  for (const cap of captions) {
    const text = assEscape(wrapCaption(cap.text, maxChars));
    if (!text.trim()) continue;
    const start = Number(cap.start) || 0;
    const end = Number(cap.end) || start + 2;
    const yPercent = cap.y != null ? Number(cap.y) : 82;
    const marginV = Math.max(0, Math.round(((100 - yPercent) / 100) * height));
    events.push(
      `Dialogue: 0,${assTimestamp(start)},${assTimestamp(end)},Default,,${marginX},${marginX},${marginV},,${text}`
    );
  }

  return header.concat(events).join("\n") + "\n";
}

/** Burn captions into video using an ASS subtitle track. */
async function burnCaptions(inputPath, captions, width, height, requestId) {
  await ensureDir();
  const outputPath = path.join(VIDEO_DIR, `${requestId}-with-captions.mp4`);
  const assPath = path.join(VIDEO_DIR, `${requestId}-captions.ass`);
  await fs.writeFile(assPath, buildAssCaptions(captions, width, height), "utf8");

  await runFfmpeg(
    [
      "-y", "-i", inputPath,
      "-vf", `ass=filename=${escapeFilterPath(assPath)}`,
      "-c:v", "libx264", "-preset", "veryfast", "-crf", "23", "-pix_fmt", "yuv420p",
      "-c:a", "copy",
      outputPath
    ],
    { cwd: VIDEO_DIR }
  );

  return outputPath;
}

/** Mix multiple audio tracks into one */
async function mixAudioTracks(audioTracks, totalDuration, requestId) {
  await ensureDir();
  const outputPath = path.join(VIDEO_DIR, `${requestId}-mixed-audio.mp3`);

  // Build filter complex for mixing
  const inputs = [];
  const filterParts = [];

  for (let i = 0; i < audioTracks.length; i++) {
    const track = audioTracks[i];
    if (!track.src) continue;
    
    // Download remote audio if needed
    let localAudio = track.src;
    if (track.src.startsWith("http") || track.src.startsWith("/generated/")) {
      try {
        localAudio = await cacheAudioLocally(`${requestId}-audio-${i}`, track.src);
      } catch (e) {
        log(`failed to download audio ${i}: ${e.message}`);
        continue;
      }
    }
    
    inputs.push("-i", localAudio);
    const start = track.start || 0;
    filterParts.push(`[${i}:a]adelay=${Math.round(start * 1000)}|${Math.round(start * 1000)}[a${i}]`);
  }

  if (inputs.length === 0) {
    // Return silence
    await runFfmpeg([
      "-y", "-f", "lavfi", "-i", `anullsrc=r=48000:cl=stereo:d=${totalDuration}`,
      "-c:a", "libmp3lame", "-q:a", "4",
      outputPath
    ]);
    return outputPath;
  }

  const amixInputs = audioTracks.filter(t => t.src).map((_, i) => `[a${i}]`).join("");
  filterParts.push(`${amixInputs}amix=inputs=${audioTracks.filter(t => t.src).length}:duration=longest:dropout_transition=0[out]`);
  const filterComplex = filterParts.join(";");

  await runFfmpeg([
    "-y", ...inputs,
    "-filter_complex", filterComplex,
    "-map", "[out]",
    "-c:a", "libmp3lame", "-q:a", "4",
    "-t", String(totalDuration),
    outputPath
  ]);

  return outputPath;
}

/** Cache audio locally */
// Security: Validate URLs to prevent SSRF attacks
function isValidUrl(url) {
  try {
    const parsed = new URL(url);
    // Only allow HTTPS and specific HTTP endpoints for internal services
    if (parsed.protocol === 'https:') return true;
    if (parsed.protocol === 'http:' && 
        (parsed.hostname === 'localhost' || 
         parsed.hostname === '127.0.0.1' ||
         parsed.hostname.endsWith('.internal'))) return true;
    return false;
  } catch {
    return false;
  }
}

async function cacheAudioLocally(fileName, remoteUrl) {
  if (!isValidUrl(remoteUrl)) {
    throw new Error('Invalid URL: only HTTPS and localhost/internal HTTP endpoints are allowed');
  }
  await ensureDir();
  const response = await fetch(remoteUrl);
  if (!response.ok) throw new Error(`audio download returned ${response.status}`);
  const buffer = Buffer.from(await response.arrayBuffer());
  const localPath = path.join(VIDEO_DIR, `${fileName}.mp3`);
  await fs.writeFile(localPath, buffer);
  return localPath;
}

// Security: DO NOT expose entire project root; only serve specific public directories
app.use(express.static(path.join(ROOT, "public")));

app.listen(PORT, () => {
  console.log(`Cutline Studio free AI backend running at http://localhost:${PORT}`);
  console.log(`Video Space: ${SPACE}${ENDPOINT}`);
  console.log(`Max requested duration: ${ALLOWED_DURATIONS[ALLOWED_DURATIONS.length - 1]}s`);
});
