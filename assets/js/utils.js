/* ==========================================================================
   Cutline Studio — shared helpers
   Small, dependency-free utilities used by the store and UI components.
   ========================================================================== */

(function () {
  "use strict";

  const C = (window.Cutline = window.Cutline || {});

  C.clamp = (value, min, max) => Math.min(max, Math.max(min, value));
  C.lerp = (a, b, t) => a + (b - a) * t;

  C.uid = (prefix = "id") =>
    `${prefix}-${Math.random().toString(36).slice(2, 8)}${Date.now().toString(36).slice(-4)}`;

  C.clone = (value) => {
    if (typeof structuredClone === "function") return structuredClone(value);
    return JSON.parse(JSON.stringify(value));
  };

  C.escapeHtml = (value = "") =>
    String(value)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#039;");

  /** 00:03.24 — the timecode format used in the preview and timeline. */
  C.formatTimecode = (seconds = 0) => {
    const safe = Math.max(0, Number(seconds) || 0);
    const minutes = Math.floor(safe / 60);
    const secs = Math.floor(safe % 60);
    const centis = Math.floor((safe % 1) * 100);
    return `${String(minutes).padStart(2, "0")}:${String(secs).padStart(2, "0")}.${String(centis).padStart(2, "0")}`;
  };

  /** 0:03.2 — compact time format for caption rows. */
  C.formatShortTime = (seconds = 0) => {
    const safe = Math.max(0, Number(seconds) || 0);
    return `${Math.floor(safe / 60)}:${(safe % 60).toFixed(1).padStart(4, "0")}`;
  };

  C.formatDuration = (seconds = 0) => {
    const safe = Math.max(0, Math.round(Number(seconds) || 0));
    const m = Math.floor(safe / 60);
    const s = safe % 60;
    return m > 0 ? `${m}m ${s}s` : `${s}s`;
  };

  C.icon = (name, className = "icon") =>
    `<svg class="${className}" aria-hidden="true"><use href="#i-${name}"/></svg>`;

  C.paletteVars = (palette = {}) =>
    [
      `--p-bg:${palette.bg || "#08090d"}`,
      `--p-deep:${palette.deep || "#111428"}`,
      `--p-mid:${palette.mid || "#292052"}`,
      `--p-accent:${palette.accent || "#8b5cf6"}`,
      `--p-hot:${palette.hot || "#22d3ee"}`,
      `--p-warm:${palette.warm || "#f472b6"}`,
      `--p-light:${palette.light || "#e8eaf6"}`
    ].join(";");

  C.sceneStyle = (scene, palette) => {
    const preset = (C.SCENES && C.SCENES[scene]) || {};
    return C.paletteVars(palette || preset.palette || {});
  };

  /** Deterministic 0–1 value, so decorative canvas art is stable frame to frame. */
  C.hash = (n) => {
    const x = Math.sin(n * 127.1 + 311.7) * 43758.5453;
    return x - Math.floor(x);
  };

  C.debounce = (fn, wait = 160) => {
    let timer;
    return (...args) => {
      clearTimeout(timer);
      timer = setTimeout(() => fn(...args), wait);
    };
  };

  C.clampRange = (start, end, min, max) => {
    const safeStart = C.clamp(start, min, Math.max(min, max - 0.2));
    const safeEnd = C.clamp(end, safeStart + 0.2, max);
    return [safeStart, safeEnd];
  };

  /** Tiny event-based toast API so components don't need to know about the DOM region. */
  C.toast = (message, options = {}) => {
    document.dispatchEvent(
      new CustomEvent("cutline:toast", {
        detail: {
          message,
          type: options.type || "info",
          duration: options.duration || 3200
        }
      })
    );
  };

  C.money = (value) =>
    new Intl.NumberFormat("en-US", {
      style: "currency",
      currency: "USD",
      maximumFractionDigits: 2
    }).format(value);

  C.wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
})();
