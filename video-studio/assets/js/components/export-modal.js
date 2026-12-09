/* ==========================================================================
   ExportModal — delivery settings and the real render pipeline
   (the editor API renders the timeline with FFmpeg and returns the MP4)
   ========================================================================== */
(function (VS) {
  "use strict";
  const { icon, esc, fmtTime } = VS.util;

  const BITRATE = { "1080p": 12, "4K": 48 };

  // The renderer always writes this canvas for the chosen aspect ratio.
  const OUTPUT_SIZE = {
    "9:16": "720 × 1280",
    "16:9": "1280 × 720",
    "1:1": "1080 × 1080"
  };

  const STAGES = [
    { at: 8, label: "Preparing timeline" },
    { at: 26, label: "Rendering video track" },
    { at: 52, label: "Burning in captions" },
    { at: 74, label: "Mixing audio" },
    { at: 92, label: "Muxing container" }
  ];

  const ExportModal = {
    el: null,
    phase: "setup",
    progress: 0,
    stage: "Preparing timeline",
    timer: null,
    lastFile: "",
    lastUrl: "",

    mount(el) {
      this.el = el;
      this.el.addEventListener("click", (event) => this.handleClick(event));
      this.el.addEventListener("input", (event) => this.handleInput(event));
      this.el.addEventListener("change", (event) => this.handleInput(event));
      this.el.addEventListener("close", () => this.stop());
      this.el.addEventListener("cancel", () => this.stop());
    },

    open() {
      if (!this.el) return;
      this.phase = "setup";
      this.progress = 0;
      this.render();
      if (typeof this.el.showModal === "function") {
        if (!this.el.open) this.el.showModal();
      } else {
        this.el.setAttribute("open", "");
      }
    },

    close() {
      this.stop();
      if (typeof this.el.close === "function" && this.el.open) this.el.close();
      else this.el.removeAttribute("open");
    },

    stop() {
      if (this.timer) {
        window.clearInterval(this.timer);
        this.timer = null;
      }
    },

    /* ------------------------------------------------------------ rendering */
    render() {
      if (!this.el) return;
      if (this.phase === "rendering") this.el.innerHTML = this.renderProgress();
      else if (this.phase === "done") this.el.innerHTML = this.renderDone();
      else this.el.innerHTML = this.renderSetup();
    },

    renderSetup() {
      const settings = VS.store.state.ui.exportSettings;
      const project = VS.store.state.project;
      const duration = VS.store.endOfVideo() || 1;
      const size = this.estimateSize(duration, settings);
      const missing = this.clipsWithoutMedia();

      return `
        <div class="export-head">
          <div>
            <span class="export-kicker">${icon("download")} Delivery</span>
            <h2 id="export-title">Export project</h2>
            <p>${esc(project.title)}</p>
          </div>
          <button type="button" class="icon-btn" data-export-action="close" aria-label="Close export dialog">${icon("close")}</button>
        </div>

        <div class="export-body">
          <div class="export-main">
            <div class="export-group">
              <span class="export-label">Resolution</span>
              <div class="segmented">
                <button type="button" class="seg-btn${settings.resolution === "1080p" ? " is-active" : ""}" data-setting="resolution" data-value="1080p">1080p<small>Full HD</small></button>
                <button type="button" class="seg-btn${settings.resolution === "4K" ? " is-active" : ""}" data-setting="resolution" data-value="4K">4K<small>Ultra HD</small></button>
              </div>
            </div>

            <div class="export-group">
              <span class="export-label">Frame rate</span>
              <div class="segmented">
                <button type="button" class="seg-btn${settings.fps === 30 ? " is-active" : ""}" data-setting="fps" data-value="30">30 fps<small>Standard</small></button>
                <button type="button" class="seg-btn${settings.fps === 60 ? " is-active" : ""}" data-setting="fps" data-value="60">60 fps<small>Smooth</small></button>
              </div>
            </div>

            <div class="export-group">
              <span class="export-label">Format</span>
              <div class="segmented">
                ${["MP4", "MOV", "WebM"].map((format) => `
                  <button type="button" class="seg-btn${settings.format === format ? " is-active" : ""}" data-setting="format" data-value="${format}">${format}</button>`).join("")}
              </div>
            </div>

            <label class="export-group">
              <span class="export-label">File name</span>
              <div class="export-filename">
                <input type="text" id="export-filename" data-setting="filename" value="${esc(settings.filename)}" maxlength="80" spellcheck="false">
                <span>.${settings.format.toLowerCase()}</span>
              </div>
            </label>
          </div>

          <aside class="export-summary">
            <div class="export-summary-head">${icon("info")} Output summary</div>
            <dl>
              <div><dt>Aspect</dt><dd>${project.aspect}</dd></div>
              <div><dt>Duration</dt><dd>${fmtTime(duration)}</dd></div>
              <div><dt>Resolution</dt><dd>${OUTPUT_SIZE[project.aspect] || OUTPUT_SIZE["9:16"]}</dd></div>
              <div><dt>Frame rate</dt><dd>${settings.fps} fps</dd></div>
              <div><dt>Profile</dt><dd>${settings.resolution} · ${settings.format}</dd></div>
              <div><dt>Clips without media</dt><dd>${missing.length ? `${missing.length} empty panel${missing.length === 1 ? "" : "s"}` : "none"}</dd></div>
              <div><dt>Estimated size</dt><dd id="export-size">${size}</dd></div>
            </dl>
            <p class="export-note">${icon("sparkles")} Captions are burned in with the active preset.</p>
            ${missing.length ? `<p class="export-note export-note--warn">${icon("info")} ${missing.length} timeline clip${missing.length === 1 ? " has" : "s have"} no media file and will export as an empty panel.</p>` : ""}
          </aside>
        </div>

        <div class="export-foot">
          <span class="export-hint">${icon("info")} Rendered by the editor API with FFmpeg — the MP4 downloads when it is ready.</span>
          <div class="export-actions">
            <button type="button" class="btn btn-ghost" data-export-action="close">Cancel</button>
            <button type="button" class="btn btn-primary" data-export-action="start" autofocus>${icon("download")} Export ${settings.resolution}</button>
          </div>
        </div>`;
    },

    renderProgress() {
      const settings = VS.store.state.ui.exportSettings;
      return `
        <div class="export-head export-head--compact">
          <div>
            <span class="export-kicker">${icon("refresh")} Rendering</span>
            <h2 id="export-title">Exporting ${settings.resolution} ${settings.format}</h2>
          </div>
        </div>
        <div class="export-progress-body">
          <div class="export-ring" style="--p:${this.progress}">
            <svg viewBox="0 0 120 120" aria-hidden="true">
              <circle class="ring-track" cx="60" cy="60" r="52"></circle>
              <circle class="ring-fill" cx="60" cy="60" r="52" style="stroke-dashoffset:${(1 - this.progress / 100) * 326.7}"></circle>
            </svg>
            <strong>${Math.round(this.progress)}%</strong>
          </div>
          <p class="export-stage" id="export-stage">${esc(this.stage)}</p>
          <div class="progress-track progress-track--lg"><span id="export-bar" style="width:${this.progress}%"></span></div>
          <div class="export-steps">
            ${STAGES.map((step) => `<span class="${this.progress >= step.at ? "is-done" : ""}">${this.progress >= step.at ? icon("check") : ""} ${step.label}</span>`).join("")}
          </div>
        </div>
        <div class="export-foot">
          <span class="export-hint">${icon("info")} FFmpeg render pipeline · ${settings.fps}fps · ${settings.format}</span>
          <div class="export-actions">
            <button type="button" class="btn btn-ghost" data-export-action="cancel">Cancel render</button>
          </div>
        </div>`;
    },

    renderDone() {
      const settings = VS.store.state.ui.exportSettings;
      return `
        <div class="export-done">
          <span class="export-done-icon">${icon("check")}</span>
          <h2 id="export-title">Export complete</h2>
          <p><strong>${esc(this.lastFile)}</strong> is ready.</p>
          <div class="export-done-meta">
            <span>${settings.resolution}</span><span>${settings.fps} fps</span><span>${settings.format}</span>
          </div>
          <div class="export-actions export-actions--center">
            <button type="button" class="btn btn-ghost" data-export-action="again">Export another</button>
            <button type="button" class="btn btn-primary" data-export-action="download">${icon("download")} Download</button>
          </div>
          <button type="button" class="link-btn" data-export-action="close">Back to editor</button>
        </div>`;
    },

    /* --------------------------------------------------------------- events */
    handleInput(event) {
      const field = event.target.closest("[data-setting]");
      if (!field) return;
      const key = field.dataset.setting;
      if (key === "filename") {
        VS.store.actions.setExportSettings({ filename: field.value });
        return;
      }
      const value = key === "fps" ? Number(field.value) : field.value;
      VS.store.actions.setExportSettings({ [key]: value });
      this.render();
    },

    handleClick(event) {
      const setting = event.target.closest("[data-setting]");
      if (setting && setting.dataset.value != null) {
        const key = setting.dataset.setting;
        const value = key === "fps" ? Number(setting.dataset.value) : setting.dataset.value;
        VS.store.actions.setExportSettings({ [key]: value });
        this.render();
        return;
      }

      const action = event.target.closest("[data-export-action]");
      if (!action) return;
      switch (action.dataset.exportAction) {
        case "close":
          this.close();
          break;
        case "start":
          this.start();
          break;
        case "cancel":
          this.stop();
          this.phase = "setup";
          this.render();
          VS.toast("Render cancelled", "info");
          break;
        case "again":
          this.phase = "setup";
          this.render();
          break;
        case "download":
          this.download();
          break;
        default:
          break;
      }
    },

    /* ------------------------------------------------------------ pipeline */
    async start() {
      if (this.phase === "rendering") return;
      this.phase = "rendering";
      this.progress = 0;
      this.stage = STAGES[0].label;
      this.render();

      const project = VS.store.state;

      try {
        // Real render: the adapter runs FFmpeg over the timeline and returns
        // the finished MP4.
        const result = await VS.api.post("/api/export", { project }, 30 * 60 * 1000);

        this.progress = 100;
        this.stage = "Complete";
        this.lastUrl = result.video_url || "";
        this.lastFile = `${VS.store.state.ui.exportSettings.filename || "vanta-export"}.mp4`;
        this.render();

        // Pull the rendered file down as a blob so the browser downloads it
        // instead of navigating away from the editor.
        const settings = VS.store.state.ui.exportSettings;
        const filename = `${settings.filename || "vanta-export"}.mp4`;
        const file = await fetch(result.video_url);
        if (!file.ok) throw new Error("Could not fetch the rendered file");
        const blob = await file.blob();
        const objectUrl = URL.createObjectURL(blob);
        const a = document.createElement("a");
        a.href = objectUrl;
        a.download = filename;
        document.body.appendChild(a);
        a.click();
        a.remove();
        window.setTimeout(() => URL.revokeObjectURL(objectUrl), 4000);

        VS.toast("Export complete!", "success");
      } catch (error) {
        VS.toast(`Export failed: ${error.message}`, "error");
      } finally {
        this.phase = "idle";
        this.render();
      }
    },

    download() {
      // The finished MP4 is downloaded by start(); this only re-downloads the
      // file the renderer produced.
      const lastUrl = this.lastUrl;
      if (!lastUrl) {
        VS.toast("Render the project first", "warn");
        return;
      }
      const settings = VS.store.state.ui.exportSettings;
      fetch(lastUrl)
        .then((response) => {
          if (!response.ok) throw new Error(`HTTP ${response.status}`);
          return response.blob();
        })
        .then((blob) => {
          const url = URL.createObjectURL(blob);
          const link = document.createElement("a");
          link.href = url;
          link.download = `${settings.filename || "vanta-export"}.mp4`;
          document.body.appendChild(link);
          link.click();
          link.remove();
          window.setTimeout(() => URL.revokeObjectURL(url), 2000);
          VS.toast("Export downloaded", "success");
        })
        .catch((error) => VS.toast(`Download failed: ${error.message}`, "error"));
    },

    estimateSize(duration, settings) {
      const mbps = BITRATE[settings.resolution] || 12;
      const size = (mbps * duration) / 8;
      return size >= 1000 ? `${(size / 1000).toFixed(2)} GB` : `${size.toFixed(1)} MB`;
    },

    // Clips whose media file is missing export as empty panels. Report them
    // instead of pretending the timeline is fully backed by footage.
    clipsWithoutMedia() {
      const state = VS.store.state;
      const media = new Map((state.media || []).map((item) => [item.id, item]));
      return (state.clips || []).filter((clip) => {
        const source = clip.src || (clip.mediaId && media.get(clip.mediaId) ? media.get(clip.mediaId).src : null);
        return !source;
      });
    }
  };

  VS.components = VS.components || {};
  VS.components.exportModal = ExportModal;
})(window.VS);
