/* ==========================================================================
   Free narrator voiceover generator
   --------------------------------------------------------------------------
   Uses Google Translate TTS over HTTPS (no API key) to render one MP3 per
   caption segment, measures the real duration with ffprobe, inserts measured
   gaps, and concatenates everything into one narration track. The returned
   caption timestamps come from the actual audio, not static intervals.
   ========================================================================== */

const fs = require("node:fs/promises");
const path = require("node:path");
const { spawn } = require("node:child_process");

const AUDIO_DIR = path.join(__dirname, "..", "generated", "audio");
const FFMPEG = process.env.FFMPEG_PATH || "ffmpeg";
const FFPROBE = process.env.FFPROBE_PATH || "ffprobe";
const TTS_LANG = process.env.TTS_LANG || "en";
const TTS_GAP = Number(process.env.TTS_GAP || 0.22);

function run(command, args) {
  return new Promise((resolve, reject) => {
    const child = spawn(command, args, { windowsHide: true });
    let stderr = "";
    child.stderr.on("data", (chunk) => {
      stderr += chunk.toString();
      if (stderr.length > 12000) stderr = stderr.slice(-12000);
    });
    child.on("error", (error) => reject(new Error(`${command} could not start: ${error.message}`)));
    child.on("close", (code) => {
      if (code === 0) resolve();
      else reject(new Error(`${command} exited ${code}: ${stderr.slice(-500)}`));
    });
  });
}

async function durationOf(file) {
  return new Promise((resolve, reject) => {
    const child = spawn(
      FFPROBE,
      ["-v", "error", "-show_entries", "format=duration", "-of", "default=noprint_wrappers=1:nokey=1", file],
      { windowsHide: true }
    );
    let stdout = "";
    let stderr = "";
    child.stdout.on("data", (chunk) => { stdout += chunk.toString(); });
    child.stderr.on("data", (chunk) => { stderr += chunk.toString(); });
    child.on("error", (error) => reject(new Error(`ffprobe could not start: ${error.message}`)));
    child.on("close", (code) => {
      if (code !== 0) return reject(new Error(`ffprobe failed: ${stderr.slice(-300)}`));
      const value = Number.parseFloat(stdout.trim());
      if (!Number.isFinite(value)) return reject(new Error("ffprobe returned no duration"));
      resolve(value);
    });
  });
}

function splitText(text, maxLength = 180) {
  const words = String(text).split(/\s+/).filter(Boolean);
  const chunks = [];
  let current = "";
  for (const word of words) {
    const candidate = current ? `${current} ${word}` : word;
    if (candidate.length > maxLength && current) {
      chunks.push(current);
      current = word;
    } else {
      current = candidate;
    }
  }
  if (current) chunks.push(current);
  return chunks.length ? chunks : [" "];
}

async function fetchTtsChunk(text) {
  const url =
    "https://translate.google.com/translate_tts?ie=UTF-8&client=tw-ob&tl=" +
    encodeURIComponent(TTS_LANG) +
    "&q=" +
    encodeURIComponent(text);
  const response = await fetch(url, {
    signal: AbortSignal.timeout(25000),
    headers: { "User-Agent": "Mozilla/5.0" }
  });
  if (!response.ok) throw new Error(`TTS returned ${response.status}`);
  const buffer = Buffer.from(await response.arrayBuffer());
  if (buffer.byteLength < 500) throw new Error("TTS returned an empty audio file");
  return buffer;
}

function concatList(files) {
  return files
    .map((file) => `file '${file.replace(/\\/g, "/").replace(/'/g, "'\\''")}'`)
    .join("\n");
}

async function concatAudio(files, output) {
  const listPath = `${output}.txt`;
  await fs.writeFile(listPath, concatList(files), "utf8");
  try {
    await run(FFMPEG, ["-y", "-f", "concat", "-safe", "0", "-i", listPath, "-c", "copy", output]);
  } catch {
    await run(FFMPEG, [
      "-y", "-f", "concat", "-safe", "0", "-i", listPath,
      "-c:a", "libmp3lame", "-q:a", "4", output
    ]);
  }
  await fs.unlink(listPath).catch(() => {});
}

async function makeSilence(file, seconds) {
  await run(FFMPEG, [
    "-y", "-f", "lavfi", "-t", String(seconds),
    "-i", "anullsrc=r=24000:cl=mono",
    "-c:a", "libmp3lame", "-q:a", "9", file
  ]);
  return file;
}

/** Synthesize one caption segment into a single MP3 file. */
async function synthesizeSegment(text, outputFile, requestId, segmentIndex) {
  const chunks = splitText(text);
  const chunkFiles = [];
  for (let index = 0; index < chunks.length; index += 1) {
    const chunkPath = path.join(AUDIO_DIR, `${requestId}-voice-${segmentIndex}-${index}.mp3`);
    await fs.writeFile(chunkPath, await fetchTtsChunk(chunks[index]));
    chunkFiles.push(chunkPath);
  }
  if (chunkFiles.length === 1) {
    await fs.rename(chunkFiles[0], outputFile).catch(async () => {
      await fs.copyFile(chunkFiles[0], outputFile);
      await fs.unlink(chunkFiles[0]).catch(() => {});
    });
  } else {
    await concatAudio(chunkFiles, outputFile);
    await Promise.all(chunkFiles.map((file) => fs.unlink(file).catch(() => {})));
  }
  return outputFile;
}

/**
 * Generate narration and return sentence-level caption timings from real audio.
 */
async function synthesizeVoiceover(segments, requestId) {
  await fs.mkdir(AUDIO_DIR, { recursive: true });
  const parts = [];
  const captions = [];
  const warnings = [];
  let cursor = 0;

  for (let index = 0; index < segments.length; index += 1) {
    const text = String(segments[index] || "").trim() || " ";
    const segmentFile = path.join(AUDIO_DIR, `${requestId}-voice-${index}.mp3`);
    let duration;

    try {
      await synthesizeSegment(text, segmentFile, requestId, index);
      duration = await durationOf(segmentFile);
    } catch (error) {
      // The voice track is degraded, but it is never silently replaced: the
      // warning travels back to the editor with the response.
      console.warn(`[tts] segment ${index} failed, using timed silence:`, error.message);
      warnings.push(`Narration segment ${index + 1} failed (${error.message}); it is silent in the export.`);
      const estimated = Math.max(1.2, text.split(/\s+/).length * 0.42);
      await makeSilence(segmentFile, estimated);
      duration = await durationOf(segmentFile);
    }

    const start = cursor;
    const end = cursor + duration;
    captions.push({
      id: `${requestId}-cap-${index}`,
      start: Number(start.toFixed(2)),
      end: Number(end.toFixed(2)),
      text,
      kind: "caption",
      animation: "pop"
    });
    parts.push(segmentFile);
    cursor = end;

    if (index < segments.length - 1) {
      const gapFile = path.join(AUDIO_DIR, `${requestId}-gap-${index}.mp3`);
      await makeSilence(gapFile, TTS_GAP);
      parts.push(gapFile);
      cursor += TTS_GAP;
    }
  }

  const voiceoverPath = path.join(AUDIO_DIR, `${requestId}-voiceover.mp3`);
  await concatAudio(parts, voiceoverPath);
  const duration = await durationOf(voiceoverPath);

  return { audioPath: voiceoverPath, duration, captions, warnings };
}

module.exports = { synthesizeVoiceover, durationOf, AUDIO_DIR };
