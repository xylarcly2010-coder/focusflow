/* ==========================================================================
   ExportModal — resolution, frame rate, format and the real render queue
   ========================================================================== */

(function () {
  "use strict";

  const C = window.Cutline;

  class ExportModal {
    constructor(store) {
      this.store = store;
      this.root = document.getElementById("export-root");
      this.root.innerHTML = `
        <div class="modal-backdrop" id="export-backdrop" hidden>
          <div class="export-modal" role="dialog" aria-modal="true" aria-labelledby="export-title" aria-describedby="export-subtitle">
            <div class="export-header">
              <div>
                <span class="panel-kicker">DELIVER</span>
                <h2 id="export-title">Export project</h2>
                <p id="export-subtitle">Render a platform-ready master with captions burned in.</p>
              </div>
              <button class="icon-btn" id="export-close" type="button" title="Close" aria-label="Close export dialog">${C.icon("x")}</button>
            </div>
            <div id="export-content"></div>
          </div>
        </div>
      `;
      this.backdrop = this.root.querySelector("#export-backdrop");
      this.modal = this.root.querySelector(".export-modal");
      this.content = this.root.querySelector("#export-content");
      this._bind();
      this._lastFocus = null;
      store.subscribe((state, kind) => {
        if (kind === "export") this.sync(state);
      });
      this.sync(store.state);
    }

    _bind() {
      this.root.querySelector("#export-close").addEventListener("click", () => this.close());
      this.backdrop.addEventListener("mousedown", (event) => {
        if (event.target === this.backdrop) this.close();
      });
      document.addEventListener("keydown", (event) => {
        if (this.backdrop.hidden) return;
        if (event.key === "Escape") {
          event.preventDefault();
          this.close();
          return;
        }
        if (event.key === "Tab") this._trapFocus(event);
      });

      this.content.addEventListener("click", (event) => {
        const resolution = event.target.closest("[data-resolution]");
        if (resolution) {
          this._setOptions({ resolution: resolution.dataset.resolution });
          return;
        }
        const fps = event.target.closest("[data-fps]");
        if (fps) {
          this._setOptions({ fps: Number(fps.dataset.fps) });
          return;
        }
        const action = event.target.closest("[data-export-action]")?.dataset.exportAction;
        if (action === "start") this.startExport();
        if (action === "close") this.close();
        if (action === "again") {
          this.store.updateExport({ status: "idle", progress: 0, stage: "", detail: "", result: null });
        }
        if (action === "download") {
          this.downloadRender();
        }
      });
    }

    close() {
      if (this.store.state.ui.export.status === "running") {
        C.toast("Render in progress — one moment", { type: "warn" });
        return;
      }
      this.store.closeExport();
    }

    _setOptions(patch) {
      const options = { ...this.store.state.ui.export.options, ...patch };
      this.store.updateExport({ options });
    }

    sync(state) {
      const exp = state.ui.export;
      if (!exp.open) {
        this.backdrop.hidden = true;
        document.body.classList.remove("modal-open");
        return;
      }

      if (this.backdrop.hidden) {
        this._lastFocus = document.activeElement;
        this.backdrop.hidden = false;
        document.body.classList.add("modal-open");
      }

      if (exp.status === "idle") this.renderConfig();
      else if (exp.status === "running") this.renderProgress();
      else if (exp.status === "done") this.renderDone();

      if (!this._focused) {
        this._focused = true;
        requestAnimationFrame(() => {
          const target = this.content.querySelector("button, input, select");
          target?.focus();
        });
      }
    }

    renderConfig() {
      const state = this.store.state;
      const exp = state.ui.export;
      const project = state.project;
      const firstClip = project.clips[0];
      const size = C.services.estimateExportSize(project, exp.options);
      this.content.innerHTML = `
        <div class="export-body">
          <div class="export-summary">
            <div class="export-thumb ${firstClip ? `scene-${firstClip.scene}` : ""}" style="${firstClip ? C.sceneStyle(firstClip.scene, firstClip.palette) : ""}">
              <span class="export-thumb-overlay">
                <span class="export-thumb-play">${C.icon("play")}</span>
                <span class="export-thumb-meta">${C.formatTimecode(this.store.duration)} · ${project.aspect}</span>
              </span>
            </div>
            <div class="export-project-copy">
              <span class="panel-kicker">MASTER FILE</span>
              <h3>${C.escapeHtml(project.title)}</h3>
              <p>${project.clips.length} clips · ${project.captions.length} captions · ${project.audio.length} audio track${project.audio.length === 1 ? "" : "s"}</p>
            </div>
            <div class="export-estimate">
              <span>Estimated size</span>
              <strong>${size} MB</strong>
            </div>
          </div>

          <div class="export-form">
            <div class="export-field">
              <div class="export-field-label"><span>Resolution</span><small>${project.aspect === "16:9" ? "Landscape master" : "Vertical master"}</small></div>
              <div class="export-option-row">
                <button class="export-option ${exp.options.resolution === "1080p" ? "is-active" : ""}" data-resolution="1080p" type="button">
                  <span class="option-radio"></span>
                  <span class="option-copy"><strong>1080p</strong><small>Full HD · recommended</small></span>
                  <span class="option-badge">FAST</span>
                </button>
                <button class="export-option ${exp.options.resolution === "4K" ? "is-active" : ""}" data-resolution="4K" type="button">
                  <span class="option-radio"></span>
                  <span class="option-copy"><strong>4K UHD</strong><small>3840 × 2160 · premium</small></span>
                  <span class="option-badge">MAX</span>
                </button>
              </div>
            </div>

            <div class="export-field">
              <div class="export-field-label"><span>Frame rate</span><small>Smoothness</small></div>
              <div class="segmented export-segmented">
                <button data-fps="30" class="${exp.options.fps === 30 ? "is-active" : ""}" type="button">30 fps</button>
                <button data-fps="60" class="${exp.options.fps === 60 ? "is-active" : ""}" type="button">60 fps</button>
              </div>
            </div>

            <div class="export-field">
              <div class="export-field-label"><span>Format</span><small>H.264 · AAC</small></div>
              <div class="export-format">
                <span class="format-icon">MP4</span>
                <span><strong>MP4 video</strong><small>Best for TikTok, Reels, Shorts and YouTube</small></span>
                <span class="format-check">${C.icon("check")}</span>
              </div>
            </div>

            <div class="export-toggle-row">
              <div><strong>Burn captions</strong><small>${project.captionsEnabled ? "Captions will be rendered into the video" : "Captions are currently hidden"}</small></div>
              <span class="export-pill">${project.captionsEnabled ? "ON" : "OFF"}</span>
            </div>
          </div>
        </div>

        <div class="export-footer">
          <span class="export-footnote">${C.icon("sparkles")} Rendered by the editor API with FFmpeg</span>
          <div class="export-footer-actions">
            <button class="secondary-btn" data-export-action="close" type="button">Cancel</button>
            <button class="primary-btn export-start" data-export-action="start" type="button">
              ${C.icon("download")} Start export
            </button>
          </div>
        </div>
      `;
    }

    renderProgress() {
      const exp = this.store.state.ui.export;
      this.content.innerHTML = `
        <div class="export-progress-view">
          <div class="render-orb">
            <span class="render-orb-ring"></span>
            <span class="render-orb-core">${Math.round(exp.progress || 0)}<small>%</small></span>
          </div>
          <div class="render-copy">
            <span class="panel-kicker">RENDERING MASTER</span>
            <h3>${C.escapeHtml(exp.stage || "Preparing render")}</h3>
            <p>${C.escapeHtml(exp.detail || "Building your timeline")}</p>
          </div>
          <div class="render-progress-track"><span style="width:${exp.progress || 0}%"></span></div>
          <div class="render-stage-list">
            <span class="${exp.progress >= 12 ? "is-done" : ""}">Timeline</span>
            <span class="${exp.progress >= 34 ? "is-done" : ""}">Scenes</span>
            <span class="${exp.progress >= 61 ? "is-done" : ""}">Captions</span>
            <span class="${exp.progress >= 82 ? "is-done" : ""}">Audio</span>
            <span class="${exp.progress >= 100 ? "is-done" : ""}">Encode</span>
          </div>
          <p class="render-hint">Keep this tab open. Your project is safe.</p>
        </div>
        <div class="export-footer">
          <span class="export-footnote">${C.icon("clock")} ${exp.progress || 0}% · ${C.escapeHtml(exp.stage || "")}</span>
          <div class="export-footer-actions">
            <button class="secondary-btn" type="button" disabled>Rendering…</button>
          </div>
        </div>
      `;
    }

    renderDone() {
      const exp = this.store.state.ui.export;
      const result = exp.result || {};
      this.content.innerHTML = `
        <div class="export-done-view">
          <span class="done-check">${C.icon("check")}</span>
          <span class="panel-kicker">RENDER COMPLETE</span>
          <h3>Your master is ready.</h3>
          <p>${C.escapeHtml(result.fileName || "cutline-export.mp4")}</p>
          <div class="done-meta-grid">
            <div><span>Resolution</span><strong>${result.resolution || exp.options.resolution}</strong></div>
            <div><span>Frame rate</span><strong>${result.fps || exp.options.fps} fps</strong></div>
            <div><span>Format</span><strong>${result.format || "MP4"}</strong></div>
            <div><span>Render ID</span><strong>${C.escapeHtml(result.renderId || "-")}</strong></div>
          </div>
          <div class="done-note">
            ${C.icon("sparkles")}
            <span>Rendered with FFmpeg from your real media files. The MP4 is served from the editor API.</span>
          </div>
        </div>
        <div class="export-footer">
          <button class="text-btn" data-export-action="again" type="button">${C.icon("refresh")} Render another</button>
          <div class="export-footer-actions">
            <button class="secondary-btn" data-export-action="close" type="button">Back to editor</button>
            <button class="primary-btn" data-export-action="download" type="button">${C.icon("download")} Download MP4</button>
          </div>
        </div>
      `;
    }

    async startExport() {
      const exp = this.store.state.ui.export;
      if (exp.status === "running") return;
      this.store.updateExport({ status: "running", progress: 0, stage: "Preparing timeline", detail: "Queuing render" });
      try {
        const result = await C.services.exportTimeline(
          this.store.state.project,
          exp.options,
          (progress) => {
            this.store.updateExport({
              status: "running",
              progress: progress.progress,
              stage: progress.stage,
              detail: progress.detail
            });
          }
        );
        this.store.updateExport({
          status: "done",
          progress: 100,
          stage: "Complete",
          detail: "Master ready",
          result
        });
        C.toast("Export complete", { type: "success" });
      } catch (error) {
        console.error(error);
        this.store.updateExport({ status: "idle", progress: 0, stage: "", detail: "" });
        C.toast(`Export failed - ${error.message}`, { type: "error" });
      }
    }

    /** Pull the rendered MP4 down as a blob so the browser saves the file. */
    async downloadRender() {
      const result = this.store.state.ui.export.result || {};
      const url = result.video_url;
      if (!url) {
        C.toast("The render has no file to download", { type: "warn" });
        return;
      }
      try {
        const response = await fetch(url);
        if (!response.ok) throw new Error(`HTTP ${response.status}`);
        const blob = await response.blob();
        const objectUrl = URL.createObjectURL(blob);
        const link = document.createElement("a");
        link.href = objectUrl;
        link.download = result.fileName || "cutline-export.mp4";
        document.body.appendChild(link);
        link.click();
        link.remove();
        window.setTimeout(() => URL.revokeObjectURL(objectUrl), 4000);
      } catch (error) {
        console.error(error);
        C.toast(`Could not download the render - ${error.message}`, { type: "error" });
      }
    }

    _trapFocus(event) {
      const focusable = [...this.modal.querySelectorAll(
        'button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])'
      )].filter((element) => element.offsetParent !== null);
      if (!focusable.length) return;
      const first = focusable[0];
      const last = focusable[focusable.length - 1];
      if (event.shiftKey && document.activeElement === first) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault();
        first.focus();
      }
    }
  }

  C.ExportModal = ExportModal;
})();
