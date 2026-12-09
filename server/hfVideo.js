/* ==========================================================================
   Free AI Video Generator — Hugging Face Gradio Client
   --------------------------------------------------------------------------
   Connects to public text-to-video Spaces anonymously by default. If HF_TOKEN
   is set, it is passed to Gradio for higher queue priority/private Spaces.

   Fixes for the free ZeroGPU/GPU flow:
   - Tries several public Spaces (HF_SPACES="owner/space:/endpoint,...") and
     auto-detects a text-to-video endpoint when the endpoint is not fixed.
   - Maps our prompt/aspect/duration onto each Space's real API parameters.
   - Understands Gradio video outputs that return a server-local path such as
     /tmp/gradio/.../output.mp4 and converts it to the Space /gradio_api/file=
     URL instead of failing with "did not return a video URL".
   - Retries transient queue/timeout failures and keeps the error readable.
   ========================================================================== */

const { Client } = require("@gradio/client");

const PRIMARY_SPACE = process.env.HF_SPACE || "Lightricks/ltx-video-distilled";
const PRIMARY_ENDPOINT = process.env.HF_ENDPOINT || "/text_to_video";
// Kept for backwards-compatible imports in server/index.js.
const SPACE = PRIMARY_SPACE;
const ENDPOINT = PRIMARY_ENDPOINT;

const HF_TOKEN = process.env.HF_TOKEN || "";

const NEGATIVE_PROMPT =
  "worst quality, inconsistent motion, blurry, jittery, distorted, morphing, extra limbs, watermark, text overlay";

const DEFAULT_SPACES = [
  `${PRIMARY_SPACE}:${PRIMARY_ENDPOINT}`,
  "DeepRat/LTX-Video-ZeroGPU-Optimized:/text_to_video",
  // Upsampler/ltx-video is image-to-video only (requires input image), excluded from text-to-video defaults
];

function dimensionsForAspect(aspect) {
  if (aspect === "9:16") return { width: 512, height: 704 };
  if (aspect === "1:1") return { width: 576, height: 576 };
  return { width: 704, height: 512 };
}

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function withTimeout(promise, ms, label) {
  let timer;
  const timeout = new Promise((_, reject) => {
    timer = setTimeout(() => reject(new Error(`${label} timed out after ${ms}ms`)), ms);
  });
  return Promise.race([promise, timeout]).finally(() => clearTimeout(timer));
}

function parseProviders() {
  const raw = (process.env.HF_SPACES || "").trim() || DEFAULT_SPACES.join(",");
  const seen = new Set();
  const providers = [];
  for (const entry of raw.split(",")) {
    const item = entry.trim();
    if (!item) continue;
    const colon = item.indexOf(":");
    const space = (colon === -1 ? item : item.slice(0, colon)).trim();
    let endpoint = colon === -1 ? null : item.slice(colon + 1).trim();
    if (!space) continue;
    if (!endpoint) endpoint = null;
    const key = `${space}|${endpoint || ""}`;
    if (seen.has(key)) continue;
    seen.add(key);
    providers.push({ space, endpoint });
  }
  if (!providers.length) providers.push({ space: PRIMARY_SPACE, endpoint: PRIMARY_ENDPOINT });
  return providers;
}

function friendlyError(error, providers) {
  const message = String(error?.message || error || "");
  if (/ZeroGPU|quota exceeded|exceeded your .*quota/i.test(message)) {
    return new Error(
      "The free Hugging Face GPU quota is exhausted (ZeroGPU). Add an HF_TOKEN to .env " +
        "for a larger quota, or try again later."
    );
  }
  if (/queue|busy|full|waiting|rate limit|429|503|502|timeout|timed out/i.test(message)) {
    const tried = providers?.length ? ` Tried: ${providers.map((p) => p.space).join(", ")}.` : "";
    return new Error(
      "The free Hugging Face GPU queue is busy right now. Wait a minute and try again, " +
        "or set HF_SPACES in .env to another public text-to-video Space." + tried
    );
  }
  // Generic "Something went wrong" from HF reverse proxy (502/503 on cold start or overload)
  if (/something went wrong/i.test(message)) {
    const tried = providers?.length ? ` Tried: ${providers.map((p) => p.space).join(", ")}.` : "";
    return new Error(
      "Hugging Face returned a generic error (proxy/502). The Space may be cold-starting or overloaded. " +
      "Wait 30–60 seconds and retry, or add an HF_TOKEN for priority access." + tried
    );
  }
  if (/did not return a video URL|no text-to-video endpoint|Space.*not.*found|404/i.test(message)) {
    const tried = providers?.length ? ` Tried: ${providers.map((p) => p.space).join(", ")}.` : "";
    return new Error(`Hugging Face did not return a usable video.${tried} ${message}`.trim());
  }
  return new Error(message || "Hugging Face video generation failed.");
}

function encodeFilePath(value) {
  // Match @gradio/client: encode each path segment but keep slashes readable.
  return String(value)
    .split("/")
    .map((segment) => encodeURIComponent(segment))
    .join("/");
}

function spaceBase(ctx) {
  if (ctx?.root) return String(ctx.root).replace(/\/$/, "");
  if (ctx?.space) return `https://huggingface.co/spaces/${ctx.space}`;
  return `https://huggingface.co/spaces/${SPACE}`;
}

function extractVideoUrl(data, depth = 0, ctx = {}) {
  if (depth > 10 || data == null) return null;

  if (typeof data === "string") {
    const value = data.trim();
    if (!value) return null;
    if (/^https?:\/\//i.test(value)) {
      if (/\.(mp4|webm|mov)(\?|$)/i.test(value)) return value;
      if (/file=|gradio_api|\/files\//i.test(value)) return value;
      return null;
    }
    if (/^\/gradio_api\/file=|^\/file=|^\/gradio_api\/file\//i.test(value)) {
      return new URL(value, `${spaceBase(ctx)}/`).href;
    }
    // Gradio often returns a server-local path for Video outputs, e.g.
    // /tmp/gradio/.../output_12345.mp4. Turn that into a downloadable file URL.
    if (/\.(mp4|webm|mov)$/i.test(value)) {
      const base = spaceBase(ctx);
      const prefix = ctx.apiPrefix || "/gradio_api";
      return `${base}${prefix}/file=${encodeFilePath(value)}`;
    }
    return null;
  }

  if (Array.isArray(data)) {
    for (const item of data) {
      const found = extractVideoUrl(item, depth + 1, ctx);
      if (found) return found;
    }
    return null;
  }

  if (typeof data === "object") {
    for (const key of ["url", "video", "path", "file", "output", "data", "name", "results"]) {
      if (key in data && data[key] != null) {
        const found = extractVideoUrl(data[key], depth + 1, ctx);
        if (found) return found;
      }
    }
    for (const value of Object.values(data)) {
      const found = extractVideoUrl(value, depth + 1, ctx);
      if (found) return found;
    }
  }
  return null;
}

/** Render a short, readable summary of a Gradio payload for error messages. */
function summarizePayload(data, depth = 0) {
  if (depth > 4 || data == null) return String(data);
  if (typeof data === "string") return data.slice(0, 240);
  if (Array.isArray(data)) {
    return `[${data.slice(0, 4).map((item) => summarizePayload(item, depth + 1)).join(", ")}]`;
  }
  if (typeof data === "object") {
    const entries = Object.entries(data)
      .slice(0, 8)
      .map(([key, value]) => `${key}: ${summarizePayload(value, depth + 1)}`);
    return `{${entries.join(", ")}}`;
  }
  return String(data);
}

function statusUpdate(status) {
  if (!status) return null;
  const progress = status.progress_data?.[0]?.progress;
  if (status.stage === "error") {
    const detail = status.message || status.title || "Generation failed";
    return { stage: "Queue error", detail, progress: 0, failed: true };
  }
  if (status.stage === "generating") {
    return {
      stage: "Rendering video",
      detail: "Hugging Face GPU is generating the scene",
      progress: typeof progress === "number" ? Math.max(20, Math.min(95, Math.round(progress * 100))) : 55
    };
  }
  if (status.stage === "pending") {
    const position = status.position ?? 0;
    return {
      stage: "Waiting in free GPU queue",
      detail: position ? `Queue position ${position}` : "Waiting for a free GPU",
      progress: Math.max(8, Math.min(18, 8 + position))
    };
  }
  return { stage: "Completing render", detail: "Preparing MP4", progress: 96 };
}

function clampFromDescription(value, description, fallbackMin, fallbackMax) {
  let min = fallbackMin;
  let max = fallbackMax;
  const match = String(description || "").match(/between\s+([\d.]+)\s+and\s+([\d.]+)/i);
  if (match) {
    min = Number(match[1]);
    max = Number(match[2]);
  }
  const num = Number(value);
  if (!Number.isFinite(num)) return fallbackMin;
  return Math.max(min, Math.min(max, num));
}

function endpointScore(name) {
  const n = name.toLowerCase();
  if (/text.?to.?video|t2v/.test(n)) return 100;
  if (/generate|predict|run/.test(n)) return 60;
  if (/video/.test(n)) return 20;
  return 0;
}

async function resolveEndpoint(app, preferred) {
  const api = await withTimeout(app.view_api(), 25000, "Space API lookup");
  const named = api.named_endpoints || {};
  if (preferred && named[preferred]) {
    return { endpoint: preferred, spec: named[preferred] };
  }
  const candidates = Object.entries(named)
    .filter(([, spec]) => (spec.parameters || []).some((p) => /prompt|text/i.test(p.parameter_name || "")))
    .filter(([name]) => endpointScore(name) > 0)
    .sort((a, b) => endpointScore(b[0]) - endpointScore(a[0]) || a[0].length - b[0].length);
  if (!candidates.length) {
    throw new Error(`No text-to-video endpoint found on this Space. Endpoints: ${Object.keys(named).join(", ")}`);
  }
  const [endpoint, spec] = candidates[0];
  return { endpoint, spec };
}

function buildPayload(spec, vars) {
  const payload = {};
  for (const p of spec.parameters || []) {
    const name = String(p.parameter_name || p.label || "");
    const desc = String(p.description || "");
    let value = p.parameter_has_default ? p.parameter_default : null;

    if (/negative/i.test(name)) value = NEGATIVE_PROMPT;
    else if (/prompt|\btext\b|instruction|caption/i.test(name)) value = vars.prompt;

    if (/^(mode|task)$/i.test(name) || /mode|task/i.test(name)) value = "text-to-video";
    if (/randomize/i.test(name)) value = true;
    if (/seed/i.test(name) && !/random/i.test(name)) value = Math.floor(Math.random() * 2 ** 32);
    if (/guidance|cfg/i.test(name)) value = p.parameter_has_default ? p.parameter_default : 3;
    // Multi-scale doubles GPU time; keep it off for the tiny free quota.
    if (/improve|multi.?scale|upscal/i.test(name)) value = false;
    if (/width/i.test(name)) value = vars.width;
    if (/height/i.test(name)) value = vars.height;
    if (/duration|seconds/i.test(name)) value = clampFromDescription(vars.duration, desc, 0.3, 8.5);
    if (/num_frames/i.test(name)) value = Math.max(9, Math.round((vars.duration * 30) / 8) * 8 + 1);
    if (/frames_to_use|frames.?to.?use/i.test(name)) value = 9;
    if (/fps|frame_rate/i.test(name)) value = 30;
    if (/steps/i.test(name)) value = p.parameter_has_default ? p.parameter_default : 30;
    // Never send image/video inputs for a text-to-video request.
    if (/(input_)?(image|video)[_-]?(file|path)?(filepath)?/i.test(name) && !/prompt/i.test(name)) value = null;

    if (name) payload[name] = value;
  }
  return payload;
}

async function generateVideoOnce(provider, { prompt, aspectRatio, duration, onStatus }) {
  const { width, height } = dimensionsForAspect(aspectRatio);
  const vars = {
    prompt: String(prompt).slice(0, 1400),
    width,
    height,
    duration: Math.max(0.5, Math.min(8.5, Number(duration) || 5))
  };

  const options = {
    events: ["data", "status"],
    space_status: (spaceStatus) => {
      onStatus({
        stage: `Waking ${provider.space}`,
        detail: spaceStatus?.message || spaceStatus?.status || "Connecting",
        progress: 6
      });
    }
  };
  if (HF_TOKEN && HF_TOKEN.startsWith("hf_")) options.token = HF_TOKEN;

  const app = await withTimeout(Client.connect(provider.space, options), 30000, `Connecting to ${provider.space}`);
  const ctx = { root: app.config?.root, apiPrefix: app.api_prefix || "/gradio_api", space: provider.space };
  const { endpoint, spec } = await resolveEndpoint(app, provider.endpoint);
  const payload = buildPayload(spec, vars);

  onStatus({ stage: `Submitting to ${provider.space}`, detail: endpoint, progress: 10 });
  const submission = app.submit(endpoint, payload);

  let lastData = null;
  for await (const message of submission) {
    if (message.type === "status") {
      const update = statusUpdate(message.status || message);
      if (update?.failed) throw new Error(update.detail);
      if (update) onStatus(update);
    }
    if (message.type === "data") lastData = message.data;
  }

  const videoUrl = extractVideoUrl(lastData, 0, ctx);
  if (!videoUrl) {
    throw new Error(
      `The Space finished but did not return a video URL. Endpoint ${endpoint}; response: ${summarizePayload(lastData)}`
    );
  }

  return { videoUrl, space: provider.space, endpoint };
}

/**
 * Generate a video from a text prompt via public Gradio Spaces.
 * Returns { videoUrl, space, endpoint }.
 */
async function generateVideo({ prompt, aspectRatio = "16:9", duration = 5, onStatus = () => {} }) {
  const providers = parseProviders();
  let lastError = null;

  for (const provider of providers) {
    for (let attempt = 1; attempt <= 2; attempt += 1) {
      try {
        return await generateVideoOnce(provider, { prompt, aspectRatio, duration, onStatus });
      } catch (error) {
        lastError = error;
        const message = String(error?.message || error || "");
        const transient = /queue|busy|full|waiting|rate limit|429|503|timed out|timeout|did not return a video URL/i.test(message);
        if (!transient || attempt === 2) break;
        onStatus({
          stage: `Retrying ${provider.space}`,
          detail: `Attempt ${attempt} failed (${message.slice(0, 120)})`,
          progress: 8
        });
        await sleep(1500 * attempt);
      }
    }
  }

  throw friendlyError(lastError, providers);
}

module.exports = {
  generateVideo,
  SPACE,
  ENDPOINT,
  SPACES: parseProviders(),
  extractVideoUrl,
  parseProviders
};
