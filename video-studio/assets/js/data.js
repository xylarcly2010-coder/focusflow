/* ==========================================================================
   VANTA Studio — data, presets and initial project state
   ========================================================================== */
(function (global) {
  "use strict";
  const VS = (global.VS = global.VS || {});

  /* ------------------------------------------------------------------- api */
  // The editor talks to the Python adapter. It drives the real AI render
  // backend (Gemini + Hugging Face text-to-video) and the FFmpeg exporter.
  // Override with window.VANTA_API_BASE when the adapter runs elsewhere.
  VS.API_BASE = String(global.VANTA_API_BASE || "http://localhost:8000").replace(/\/$/, "");

  VS.api = {
    async health() {
      const response = await fetch(`${VS.API_BASE}/api/health`, { cache: "no-store" });
      if (!response.ok) throw new Error(`The studio backend replied with ${response.status}`);
      return response.json();
    },
    /** POST helper that always surfaces the backend's error message. */
    async post(path, body, timeoutMs) {
      const controller = new AbortController();
      const timer = window.setTimeout(() => controller.abort(), timeoutMs || 0);
      try {
        const response = await fetch(`${VS.API_BASE}${path}`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(body),
          signal: controller.signal
        });
        const text = await response.text();
        let payload = {};
        try { payload = text ? JSON.parse(text) : {}; } catch (error) { payload = { error: text.slice(0, 300) }; }
        if (!response.ok) {
          throw new Error(payload.detail || payload.error || `Request failed (${response.status})`);
        }
        return payload;
      } catch (error) {
        if (error.name === "AbortError") throw new Error("The request timed out");
        throw error;
      } finally {
        window.clearTimeout(timer);
      }
    }
  };

  VS.ASPECTS = {
    "9:16": { ratio: 9 / 16, label: "9:16", note: "TikTok · Reels · Shorts", icon: "smartphone" },
    "16:9": { ratio: 16 / 9, label: "16:9", note: "YouTube · Landscape", icon: "monitor" },
    "1:1": { ratio: 1, label: "1:1", note: "Square · Social", icon: "square" }
  };

  VS.CAPTION_STYLES = [
    { id: "bold", name: "Bold Pop", sample: "BIG ENERGY", hint: "Hormozi-style impact" },
    { id: "minimal", name: "Minimal Clean", sample: "quiet confidence", hint: "Subtle & legible" },
    { id: "karaoke", name: "Karaoke Pop", sample: "word by word", hint: "Highlight each word" },
    { id: "neon", name: "Neon Box", sample: "AFTER HOURS", hint: "Glowing creator energy" }
  ];

  VS.FILTERS = [
    { id: "none", name: "Original", css: "none" },
    { id: "warm", name: "Golden", css: "sepia(0.22) saturate(1.25) contrast(1.04) brightness(1.04)" },
    { id: "teal", name: "Teal", css: "hue-rotate(-12deg) saturate(1.2) contrast(1.06)" },
    { id: "mono", name: "Mono", css: "grayscale(1) contrast(1.12)" },
    { id: "vivid", name: "Vivid", css: "saturate(1.55) contrast(1.12)" }
  ];

  VS.TRANSITIONS = ["fade", "slide", "glitch", "zoom", "none"];
  VS.AI_PRESETS = [
    { id: "cinematic", name: "Cinematic", scene: "city", gradient: "linear-gradient(135deg,#22d3ee,#6366f1)" },
    { id: "anime", name: "Anime", scene: "abstract", gradient: "linear-gradient(135deg,#f472b6,#8b5cf6)" },
    { id: "3d", name: "3D Render", scene: "product", gradient: "linear-gradient(135deg,#34d399,#0ea5e9)" },
    { id: "documentary", name: "Documentary", scene: "coast", gradient: "linear-gradient(135deg,#f59e0b,#ef4444)" },
    { id: "ugc", name: "UGC / Talking Head", scene: "studio", gradient: "linear-gradient(135deg,#facc15,#f472b6)" }
  ];

  VS.SCENE_LABELS = {
    city: "Neon city",
    studio: "Studio portrait",
    coast: "Coastline",
    product: "Product macro",
    abstract: "Abstract flow",
    upload: "Your footage"
  };

  VS.SAMPLE_PROMPTS = [
    "A lone cyclist weaving through neon Tokyo streets at midnight, rain-soaked reflections, cinematic anamorphic lens.",
    "Macro shot of a glass perfume bottle rotating under a single emerald spotlight, slow motion, luxury product film.",
    "Golden hour drive along a coastal highway, sun flare across the windshield, 35mm documentary style.",
    "Creator talking to camera in a moody violet studio, ring light catchlights, shallow depth of field, UGC energy.",
    "Abstract liquid gradients folding into each other, electric violet and cyan, ultra slow motion, 3D render."
  ];

  /* ------------------------------------------------------------------ utils */
  const util = (VS.util = {
    uid(prefix) {
      return `${prefix || "id"}-${Math.random().toString(36).slice(2, 9)}`;
    },
    clamp(value, min, max) {
      return Math.min(max, Math.max(min, value));
    },
    round(value, decimals) {
      const factor = Math.pow(10, decimals == null ? 1 : decimals);
      return Math.round(value * factor) / factor;
    },
    fmtTime(seconds) {
      const safe = Math.max(0, Number(seconds) || 0);
      const mins = Math.floor(safe / 60);
      const secs = Math.floor(safe % 60);
      const centis = Math.floor((safe % 1) * 100);
      return `${String(mins).padStart(2, "0")}:${String(secs).padStart(2, "0")}.${String(centis).padStart(2, "0")}`;
    },
    fmtShort(seconds) {
      const safe = Math.max(0, Number(seconds) || 0);
      return `${safe.toFixed(safe % 1 === 0 ? 0 : 1)}s`;
    },
    esc(value) {
      return String(value == null ? "" : value)
        .replace(/&/g, "&amp;")
        .replace(/</g, "&lt;")
        .replace(/>/g, "&gt;")
        .replace(/"/g, "&quot;")
        .replace(/'/g, "&#39;");
    },
    icon(name, className) {
      return `<svg class="icon${className ? " " + className : ""}" aria-hidden="true"><use href="#i-${name}"/></svg>`;
    },
    delay(ms) {
      return new Promise((resolve) => window.setTimeout(resolve, ms));
    },
    filterCss(id) {
      const filter = VS.FILTERS.find((item) => item.id === id);
      return filter ? filter.css : "none";
    }
  });

  const { uid } = util;

  /* ------------------------------------------------------------ media library */
  const media = [
    { id: "m-city", name: "Tokyo Neon — A-Roll", scene: "city", duration: 12, type: "stock" },
    { id: "m-studio", name: "Studio Portrait — B-Roll", scene: "studio", duration: 8, type: "stock" },
    { id: "m-coast", name: "Coastline Drift", scene: "coast", duration: 9, type: "stock" },
    { id: "m-product", name: "Product Macro", scene: "product", duration: 6, type: "stock" },
    { id: "m-abstract", name: "Liquid Gradient", scene: "abstract", duration: 10, type: "stock" }
    // No seeded AI clips: the "Recent generations" list only shows clips that
    // were actually rendered by the video model, never a placeholder card.
  ];

  /* ---------------------------------------------------------------- timeline */
  const clips = [
    {
      id: "c-1", mediaId: "m-city", name: "Tokyo Neon — A-Roll", scene: "city",
      start: 0, duration: 7.5, trimStart: 0, sourceDuration: 12, speed: 1,
      filter: "none", transition: "fade", x: 0, y: 0, scale: 100, rotation: 0,
      opacity: 100, volume: 80
    },
    {
      id: "c-2", mediaId: "m-studio", name: "Studio Portrait — B-Roll", scene: "studio",
      start: 7.5, duration: 5.5, trimStart: 1, sourceDuration: 8, speed: 1,
      filter: "warm", transition: "slide", x: 0, y: 0, scale: 100, rotation: 0,
      opacity: 100, volume: 80
    },
    {
      id: "c-3", mediaId: "m-product", name: "Product Macro", scene: "product",
      start: 13, duration: 5, trimStart: 0, sourceDuration: 6, speed: 1,
      filter: "vivid", transition: "zoom", x: 0, y: 0, scale: 104, rotation: 0,
      opacity: 100, volume: 80
    },
    {
      id: "c-4", mediaId: "m-coast", name: "Coastline Drift", scene: "coast",
      start: 18, duration: 4.5, trimStart: 0, sourceDuration: 9, speed: 1,
      filter: "teal", transition: "fade", x: 0, y: 0, scale: 100, rotation: 0,
      opacity: 100, volume: 80
    }
  ];

  const captions = [
    { id: "cap-1", text: "Tokyo doesn't sleep — and neither do we.", start: 0.9, end: 3.2, size: 64, color: "#ffffff", y: 82, style: "karaoke" },
    { id: "cap-2", text: "Three nights. One camera. Zero plan.", start: 3.4, end: 6.6, size: 64, color: "#ffffff", y: 82, style: "karaoke" },
    { id: "cap-3", text: "This is the shot that changed everything.", start: 7.8, end: 11.2, size: 64, color: "#ffffff", y: 82, style: "karaoke" },
    { id: "cap-4", text: "Small details. Big story.", start: 13.3, end: 16.4, size: 64, color: "#ffffff", y: 82, style: "karaoke" },
    { id: "cap-5", text: "Cut the noise. Keep the feeling.", start: 18.4, end: 21.5, size: 64, color: "#ffffff", y: 82, style: "karaoke" }
  ];

  const texts = [
    {
      id: "txt-1", text: "MIDNIGHT IN TOKYO", start: 0.6, duration: 4.2,
      x: 50, y: 27, size: 56, color: "#ffffff", animation: "fade-up"
    }
  ];

  const audio = [
    { id: "aud-1", name: "Lo-fi Bed — Midnight", start: 0, duration: 24, volume: 42, fade: 1.2, type: "music" },
    { id: "aud-2", name: "Voiceover — Take 3", start: 0.8, duration: 11, volume: 100, fade: 0.4, type: "voice" }
  ];

  /* ------------------------------------------------------------- initial state */
  VS.createInitialState = function createInitialState() {
    return {
      project: {
        title: "Midnight in Tokyo — Reel 01",
        aspect: "9:16",
        resolution: "1080p",
        fps: 30,
        format: "MP4",
        zoom: 1,
        pps: 54,
        playhead: 1.4,
        playing: false,
        muted: false,
        volume: 80,
        captionsEnabled: true,
        captionStyle: "karaoke",
        activeTab: "ai",
        selected: { type: "clip", id: "c-1" }
      },
      media,
      clips,
      captions,
      texts,
      audio,
      ui: {
        credits: 84,
        creditLimit: 100,
        guides: false,
        selectedMediaId: "m-city",
        trimStart: 1,
        trimEnd: 8.5,
        highlights: [],
        draftPrompt: "A lone cyclist weaving through neon Tokyo streets at midnight, rain-soaked reflections, cinematic anamorphic lens.",
        draftOverlay: "",
        draftVoiceover: "Tokyo never sleeps, and neither does the camera.",
        aiPreset: "cinematic",
        aiAspect: "9:16",
        aiDuration: 5,
        generatingAI: false,
        aiProgress: 0,
        aiStage: "",
        generatingCaptions: false,
        panel: null,
        exportSettings: {
          resolution: "1080p",
          fps: 30,
          format: "MP4",
          filename: "midnight-in-tokyo-reel-01"
        }
      }
    };
  };

  /* ------------------------------------------------------------ sample helpers */
  VS.sampleCaptionScript = [
    "Tokyo doesn't sleep — and neither do we.",
    "Three nights. One camera. Zero plan.",
    "This is the shot that changed everything.",
    "Small details. Big story.",
    "Cut the noise. Keep the feeling."
  ];

  VS.makeHighlightRanges = function makeHighlightRanges(duration) {
    const safe = Math.max(2, duration || 10);
    return [
      { id: uid("hl"), label: "Hook moment", start: 0, end: Math.min(2.6, safe), score: 96 },
      { id: uid("hl"), label: "Peak action", start: safe * 0.32, end: Math.min(safe * 0.32 + 3.4, safe), score: 89 },
      { id: uid("hl"), label: "Punchline", start: safe * 0.68, end: Math.min(safe * 0.68 + 2.8, safe), score: 84 }
    ];
  };
})(window);
