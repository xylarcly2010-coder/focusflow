/* ==========================================================================
   TopBar — project identity, aspect ratio, history, zoom, export trigger
   ========================================================================== */

(function () {
  "use strict";

  const C = window.Cutline;

  class TopBar {
    constructor(store) {
      this.store = store;
      this.el = document.getElementById("topbar");
      this.el.innerHTML = `
        <div class="topbar-left">
          <div class="brand" aria-label="Cutline Studio">
            <span class="brand-mark" aria-hidden="true">
              <span class="brand-mark-glow"></span>
              <span class="brand-play"></span>
            </span>
            <span class="brand-word">CUTLINE<em>STUDIO</em></span>
          </div>
          <span class="topbar-divider" aria-hidden="true"></span>
          <div class="project-meta">
            <span class="project-label">PROJECT</span>
            <div class="project-title-row">
              <input class="project-title" id="project-title" type="text" spellcheck="false" aria-label="Project title">
              <span class="save-state" id="save-state"><span class="save-dot"></span><span>Saved</span></span>
            </div>
          </div>
        </div>

        <div class="topbar-center">
          <div class="aspect-switch" role="group" aria-label="Aspect ratio">
            <button class="aspect-btn" data-aspect="9:16" type="button" title="TikTok, Reels, Shorts">
              <span class="aspect-glyph glyph-916"></span><span>9:16</span>
            </button>
            <button class="aspect-btn" data-aspect="16:9" type="button" title="YouTube, landscape">
              <span class="aspect-glyph glyph-169"></span><span>16:9</span>
            </button>
            <button class="aspect-btn" data-aspect="1:1" type="button" title="Square social">
              <span class="aspect-glyph glyph-11"></span><span>1:1</span>
            </button>
          </div>
        </div>

        <div class="topbar-actions">
          <div class="history-group" role="group" aria-label="History">
            <button class="icon-btn" id="undo-btn" type="button" title="Undo (Ctrl+Z)" aria-label="Undo">
              ${C.icon("undo")}
            </button>
            <button class="icon-btn" id="redo-btn" type="button" title="Redo (Ctrl+Shift+Z)" aria-label="Redo">
              ${C.icon("redo")}
            </button>
          </div>

          <div class="zoom-control" role="group" aria-label="Preview zoom">
            <button class="icon-btn zoom-btn" id="zoom-out" type="button" title="Zoom out" aria-label="Zoom out">
              ${C.icon("minus")}
            </button>
            <button class="zoom-value" id="zoom-value" type="button" title="Reset zoom">100%</button>
            <button class="icon-btn zoom-btn" id="zoom-in" type="button" title="Zoom in" aria-label="Zoom in">
              ${C.icon("plus")}
            </button>
            <button class="icon-btn" id="zoom-fit" type="button" title="Fit to screen" aria-label="Fit to screen">
              ${C.icon("fit")}
            </button>
          </div>

          <button class="icon-btn sidebar-toggle" id="sidebar-toggle" type="button" title="Creator tools" aria-label="Toggle creator tools">
            ${C.icon("media")}
          </button>
          <button class="icon-btn inspector-toggle" id="inspector-toggle" type="button" title="Inspector" aria-label="Toggle inspector">
            ${C.icon("inspector")}
          </button>

          <button class="export-btn" id="export-btn" type="button">
            ${C.icon("download")}
            <span>Export</span>
            <kbd>⌘E</kbd>
          </button>
        </div>
      `;

      this.title = this.el.querySelector("#project-title");
      this.saveState = this.el.querySelector("#save-state");
      this.zoomValue = this.el.querySelector("#zoom-value");
      this.undoBtn = this.el.querySelector("#undo-btn");
      this.redoBtn = this.el.querySelector("#redo-btn");

      this._bind();
      this.sync(this.store.state);
      this.store.subscribe((state, kind, detail) => this.onState(state, kind, detail));
    }

    _bind() {
      this.el.querySelectorAll("[data-aspect]").forEach((button) => {
        button.addEventListener("click", () => this.store.setAspect(button.dataset.aspect));
      });

      this.title.addEventListener("input", () => {
        this.store.setTitle(this.title.value);
        this.saveState.classList.add("is-saving");
        this.saveState.querySelector("span:last-child").textContent = "Saving";
        clearTimeout(this._saveTimer);
        this._saveTimer = setTimeout(() => {
          this.saveState.classList.remove("is-saving");
          this.saveState.querySelector("span:last-child").textContent = "Saved";
        }, 620);
      });

      this.title.addEventListener("keydown", (event) => {
        if (event.key === "Enter") this.title.blur();
      });

      this.undoBtn.addEventListener("click", () => this.store.undo());
      this.redoBtn.addEventListener("click", () => this.store.redo());

      const setZoom = (value) => this.store.setPreviewZoom(value);
      this.el.querySelector("#zoom-out").addEventListener("click", () => setZoom(this.store.state.ui.previewZoom - 0.1));
      this.el.querySelector("#zoom-in").addEventListener("click", () => setZoom(this.store.state.ui.previewZoom + 0.1));
      this.el.querySelector("#zoom-fit").addEventListener("click", () => setZoom(1));
      this.zoomValue.addEventListener("click", () => setZoom(1));

      this.el.querySelector("#export-btn").addEventListener("click", () => this.store.openExport());
      this.el.querySelector("#inspector-toggle").addEventListener("click", () => {
        this.store.setInspector(!this.store.state.ui.inspectorOpen);
      });
      this.el.querySelector("#sidebar-toggle").addEventListener("click", () => {
        document.body.classList.toggle("sidebar-open");
      });
    }

    onState(state, kind) {
      if (kind === "time" || kind === "play" || kind === "selection") return;
      this.sync(state);
    }

    sync(state) {
      const { project, ui } = state;

      if (document.activeElement !== this.title && this.title.value !== project.title) {
        this.title.value = project.title;
      }

      this.el.querySelectorAll("[data-aspect]").forEach((button) => {
        const active = button.dataset.aspect === project.aspect;
        button.classList.toggle("is-active", active);
        button.setAttribute("aria-pressed", String(active));
      });

      this.undoBtn.disabled = !this.store.canUndo();
      this.redoBtn.disabled = !this.store.canRedo();
      this.zoomValue.textContent = `${Math.round(ui.previewZoom * 100)}%`;
      this.el.querySelector("#inspector-toggle").classList.toggle("is-active", ui.inspectorOpen);
    }
  }

  C.TopBar = TopBar;
})();
