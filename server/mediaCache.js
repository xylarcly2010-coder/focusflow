/* Cache generated MP4s locally and stitch short AI segments into one long video.
   ffmpeg is free/open source; set FFMPEG_PATH in .env if it is not on PATH. */

const fs = require("node:fs/promises");
const path = require("node:path");
const { spawn } = require("node:child_process");

const VIDEO_DIR = path.join(__dirname, "..", "generated", "videos");
const FFMPEG = process.env.FFMPEG_PATH || "ffmpeg";

async function ensureDir() {
  await fs.mkdir(VIDEO_DIR, { recursive: true });
}

function escapeConcatPath(filePath) {
  return filePath.replace(/\\/g, "/").replace(/'/g, "'\\''");
}

async function cacheVideoLocally(fileName, remoteUrl) {
  try {
    await ensureDir();
    const response = await fetch(remoteUrl);
    if (!response.ok) throw new Error(`download returned ${response.status}`);
    const buffer = Buffer.from(await response.arrayBuffer());
    await fs.writeFile(path.join(VIDEO_DIR, `${fileName}.mp4`), buffer);
    return `/generated/videos/${fileName}.mp4`;
  } catch (error) {
    console.warn("[mediaCache] using remote video URL:", error.message);
    return remoteUrl;
  }
}

/** Download a segment to an absolute local path, throwing on failure. */
async function downloadSegment(fileName, remoteUrl) {
  await ensureDir();
  const response = await fetch(remoteUrl);
  if (!response.ok) throw new Error(`segment download returned ${response.status}`);
  const buffer = Buffer.from(await response.arrayBuffer());
  const absolutePath = path.join(VIDEO_DIR, `${fileName}.mp4`);
  await fs.writeFile(absolutePath, buffer);
  return absolutePath;
}

function runFfmpeg(args, options = {}) {
  return new Promise((resolve, reject) => {
    const child = spawn(FFMPEG, args, {
      windowsHide: true,
      cwd: options.cwd || undefined
    });
    let stderr = "";
    child.stderr.on("data", (chunk) => {
      stderr += chunk.toString();
      if (stderr.length > 12000) stderr = stderr.slice(-12000);
    });
    child.on("error", (error) => reject(new Error(`ffmpeg could not start: ${error.message}`)));
    child.on("close", (code) => {
      if (code === 0) resolve();
      else reject(new Error(`ffmpeg exited with code ${code}: ${stderr.slice(-600)}`));
    });
  });
}

/**
 * Concatenate local MP4 segments into a single file trimmed to totalDuration.
 */
async function stitchVideos(segmentPaths, outputName, totalDuration) {
  if (segmentPaths.length === 1) return segmentPaths[0];
  await ensureDir();

  const listPath = path.join(VIDEO_DIR, `${outputName}-concat.txt`);
  const list = segmentPaths
    .map((file) => `file '${escapeConcatPath(file)}'`)
    .join("\n");
  await fs.writeFile(listPath, list, "utf8");

  const outputPath = path.join(VIDEO_DIR, `${outputName}.mp4`);
  const common = [
    "-y",
    "-f", "concat",
    "-safe", "0",
    "-i", listPath,
    "-t", String(totalDuration),
    "-movflags", "+faststart"
  ];

  try {
    await runFfmpeg([...common, "-c", "copy", outputPath]);
  } catch (copyError) {
    console.warn("[mediaCache] stream-copy concat failed, re-encoding:", copyError.message);
    await runFfmpeg([
      ...common,
      "-c:v", "libx264",
      "-preset", "veryfast",
      "-crf", "23",
      "-pix_fmt", "yuv420p",
      "-c:a", "aac",
      outputPath
    ]);
  }

  await fs.unlink(listPath).catch(() => {});
  return outputPath;
}

/** Mux a stitched video with the narration track into a downloadable MP4. */
async function muxVideoAudio(videoPath, audioPath, outputName, totalDuration) {
  await ensureDir();
  const outputPath = path.join(VIDEO_DIR, `${outputName}-with-audio.mp4`);
  await runFfmpeg([
    "-y",
    "-i", videoPath,
    "-i", audioPath,
    "-map", "0:v:0",
    "-map", "1:a:0",
    "-c:v", "copy",
    "-c:a", "aac",
    "-shortest",
    "-t", String(totalDuration),
    "-movflags", "+faststart",
    outputPath
  ]);
  return outputPath;
}

function publicVideoUrl(localPath, requestId) {
  if (/^https?:\/\//i.test(localPath)) return localPath;
  const generatedRoot = path.join(__dirname, "..", "generated");
  // Keep the sub-folder (videos/, audio/, cache/) so the URL resolves.
  const relative = path.relative(generatedRoot, localPath).replace(/\\/g, "/");
  const fileName = relative.startsWith("..") ? path.basename(localPath) : relative;
  const base = (process.env.PUBLIC_BASE_URL || `http://localhost:${process.env.PORT || 8787}`).replace(/\/$/, "");
  return `${base}/generated/${fileName}`;
}

module.exports = {
  cacheVideoLocally,
  downloadSegment,
  stitchVideos,
  muxVideoAudio,
  publicVideoUrl,
  ensureDir,
  VIDEO_DIR,
  runFfmpeg
};
