/* ==========================================================================
   Dev utility - seed the render cache with footage that was already rendered.
   --------------------------------------------------------------------------
   This copies EXISTING real renders (generated/videos/*.mp4) into the cache so
   the pipeline can be re-tested without spending more of the free ZeroGPU
   quota. It never creates synthetic footage: the cache only ever holds real
   model output.

   Usage: node server/seedRenderCache.js
   ========================================================================== */
const fs = require("node:fs");
const path = require("node:path");
const crypto = require("node:crypto");

const ROOT = path.join(__dirname, "..");
const CACHE_DIR = path.join(ROOT, "generated", "cache");
const VIDEOS = path.join(ROOT, "generated", "videos");

const prompt =
  "A lone cyclist weaving through neon Tokyo streets at midnight, rain-soaked reflections, cinematic anamorphic lens. " +
  "cinematic lighting, shallow depth of field, volumetric haze, film grain, anamorphic lens, highly detailed, 4k";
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

fs.mkdirSync(CACHE_DIR, { recursive: true });

const seeds = [
  { file: "8f8c30c0-9eea-4c7c-aabb-f777da5a0aa0-v0-0.mp4", index: 0 },
  { file: "8f8c30c0-9eea-4c7c-aabb-f777da5a0aa0-v1-0.mp4", index: 1 }
];

for (const seed of seeds) {
  const source = path.join(VIDEOS, seed.file);
  if (!fs.existsSync(source)) {
    console.log("missing", source);
    continue;
  }
  const key = cacheKey(prompt, "9:16", 8, seed.index);
  const target = path.join(CACHE_DIR, `${key}.mp4`);
  fs.copyFileSync(source, target);
  console.log("seeded", key, "<-", seed.file, fs.statSync(target).size, "bytes");
}
