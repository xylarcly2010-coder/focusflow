/* ==========================================================================
   LeftSidebar — AI generation, trim studio, auto captions, media & effects
   ========================================================================== */

(function () {
  "use strict";

  const C = window.Cutline;

  const PROMPT_SUGGESTIONS = [
    "A neon-lit Tokyo alley in the rain, slow dolly forward",
    "Macro shot of liquid chrome blooming into a flower",
    "Creator talking to camera in a cozy studio, warm practical lights",
    "Anime clouds drifting over a sleeping city at dusk"
  ];

  class LeftSidebar {
    constructor(store) {
      this.store = store;
      this.el = document.getElementById("left-sidebar");
      this._generating = false;
      this._transcribing = false;
      this.storyResult = null;
      this._quietSources = new Set([
        "title", "trim-slider", "caption-text", "caption-time", "inspector",
        "timeline-move", "timeline-trim", "media-effect"
      ]);
      this._render();
      this._bind();
      this.sync(store.state);
      store.subscribe((state, kind, detail) => this.onState(state, kind, detail));
    }

    /* --------------------------------------------------------------- markup */

    _render() {
      const styleCards = C.STYLE_PRESETS.map((preset) => `
        <button class="style-card" data-style="${preset.id}" type="button">
          <span class="style-art scene-${preset.scene}" style="${C.sceneStyle(preset.scene)}">
            <span class="scene-shine"></span>
            <span class="style-badge">${C.escapeHtml(preset.badge)}</span>
          </span>
          <span class="style-name">${C.escapeHtml(preset.name)}</span>
        </button>
      `).join("");

      const captionStyles = C.CAPTION_STYLES.map((style) => `
        <button class="caption-style-card" data-caption-style="${style.id}" type="button">
          <span class="caption-style-preview cap-${style.id}">${C.escapeHtml(style.sample)}</span>
          <span class="caption-style-meta">
            <strong>${C.escapeHtml(style.name)}</strong>
            <small>${C.escapeHtml(style.description)}</small>
          </span>
        </button>
      `).join("");

      this.el.innerHTML = `
        <div class="sidebar-top">
          <div class="sidebar-heading">
            <span class="sidebar-kicker">CREATOR WORKSPACE</span>
            <span class="local-pill"><span class="local-dot"></span>LOCAL</span>
          </div>
          <nav class="sidebar-tabs" role="tablist" aria-label="Studio tools">
            <button class="sidebar-tab" data-tab="ai" type="button" role="tab" aria-controls="panel-ai">
              ${C.icon("sparkles")}<span>AI Video</span>
            </button>
            <button class="sidebar-tab" data-tab="clip" type="button" role="tab" aria-controls="panel-clip">
              ${C.icon("scissors")}<span>Trim</span>
            </button>
            <button class="sidebar-tab" data-tab="captions" type="button" role="tab" aria-controls="panel-captions">
              ${C.icon("captions")}<span>Captions</span>
            </button>
            <button class="sidebar-tab" data-tab="media" type="button" role="tab" aria-controls="panel-media">
              ${C.icon("media")}<span>Media</span>
            </button>
          </nav>
        </div>

        <div class="sidebar-scroll">
          <!-- AI VIDEO GENERATOR -->
          <section class="tab-panel" data-panel="ai" id="panel-ai" role="tabpanel">
            <div class="panel-head">
              <div>
                <span class="panel-kicker">GENERATIVE VIDEO</span>
                <h2>Prompt to clip</h2>
              </div>
              <span class="beta-pill">BETA</span>
            </div>
            <p class="panel-sub">Describe a shot. Cutline builds the scene, motion and grade.</p>

            <div class="prompt-box">
              <textarea id="ai-prompt" class="prompt-input" rows="4" maxlength="420" spellcheck="false" aria-label="Video prompt">A rain-slick Tokyo alley at night, violet neon reflections, slow cinematic dolly forward</textarea>
              <div class="prompt-tools">
                <button class="prompt-enhance" id="enhance-prompt" type="button">
                  ${C.icon("wand")} Enhance
                </button>
                <span class="char-count" id="prompt-count">0 / 420</span>
              </div>
            </div>
            <div class="suggestion-row" id="prompt-suggestions">
              ${PROMPT_SUGGESTIONS.map((text) => `
                <button class="suggestion-chip" data-prompt="${C.escapeHtml(text)}" type="button">${C.escapeHtml(text.split(",")[0])}</button>
              `).join("")}
            </div>

            <div class="field-group">
              <div class="field-label"><span>Style preset</span><span class="field-hint">5 looks</span></div>
              <div class="style-grid" id="style-grid">${styleCards}</div>
            </div>

            <div class="field-split">
              <div class="field-group">
                <div class="field-label"><span>Format</span></div>
                <div class="segmented" id="ai-aspect">
                  <button data-value="9:16" type="button">9:16</button>
                  <button data-value="16:9" type="button">16:9</button>
                  <button data-value="1:1" type="button">1:1</button>
                </div>
              </div>
              <div class="field-group">
                <div class="field-label"><span>Length</span><span class="field-hint">up to 5m</span></div>
                <div class="segmented duration-segmented" id="ai-duration">
                  <button data-value="5" type="button">5s</button>
                  <button data-value="10" type="button">10s</button>
                  <button data-value="15" type="button">15s</button>
                  <button data-value="30" type="button">30s</button>
                  <button data-value="45" type="button">45s</button>
                  <button data-value="60" type="button">1m</button>
                  <button data-value="90" type="button">1.5m</button>
                  <button data-value="120" type="button">2m</button>
                  <button data-value="180" type="button">3m</button>
                  <button data-value="300" type="button">5m</button>
                </div>
                <p class="fine-print fine-print-left">Long videos render in synced 8s scenes.</p>
              </div>
            </div>

            <button class="primary-btn generate-btn" id="generate-btn" type="button">
              <span class="generate-icon">${C.icon("sparkles")}</span>
              <span class="generate-label">Generate clip</span>
              <span class="generate-meta">~12s</span>
            </button>
            <p class="fine-print"><span class="fine-dot"></span> 1 render credit · 1080p · no watermark</p>

            <div id="generation-slot" class="generation-slot"></div>
            <div id="story-result" class="story-result"></div>

            <div class="section-bar">
              <span>Recent generations</span>
              <span class="section-count" id="recent-count"></span>
            </div>
            <div class="recent-grid" id="ai-recent"></div>
          </section>

          <!-- CLIP & TRIM STUDIO -->
          <section class="tab-panel" data-panel="clip" id="panel-clip" role="tabpanel">
            <div class="panel-head">
              <div>
                <span class="panel-kicker">CLIP & TRIM STUDIO</span>
                <h2>Shape the story</h2>
              </div>
              <span class="shortcut-pill">S</span>
            </div>
            <p class="panel-sub">Trim source clips, slice at the playhead or let Cutline find the hooks.</p>
            <div id="clip-panel-body"></div>
          </section>

          <!-- AUTO CAPTIONS -->
          <section class="tab-panel" data-panel="captions" id="panel-captions" role="tabpanel">
            <div class="panel-head">
              <div>
                <span class="panel-kicker">AUTO CAPTIONS</span>
                <h2>Make every word land</h2>
              </div>
              <span class="beta-pill">AI</span>
            </div>

            <div class="toggle-row">
              <div class="toggle-copy">
                <strong>Burn captions</strong>
                <small>Show captions in preview and export</small>
              </div>
              <label class="switch">
                <input type="checkbox" id="captions-toggle" checked>
                <span class="switch-track"><span class="switch-thumb"></span></span>
              </label>
            </div>

            <div class="field-group">
              <div class="field-label"><span>Script or transcript</span><span class="field-hint">EN · auto</span></div>
              <textarea class="script-input" id="caption-script" rows="3" spellcheck="false" aria-label="Caption script"></textarea>
            </div>

            <button class="primary-btn caption-generate-btn" id="generate-captions" type="button">
              ${C.icon("captions")}
              <span class="caption-generate-label">Generate captions</span>
              <span class="caption-generate-meta">Whisper</span>
            </button>
            <div id="transcription-slot"></div>

            <div class="field-group">
              <div class="field-label"><span>Caption style</span><span class="field-hint">Live preview</span></div>
              <div class="caption-style-grid" id="caption-style-grid">${captionStyles}</div>
            </div>

            <div class="section-bar">
              <span>Caption lines <span class="section-count" id="caption-count"></span></span>
              <button class="text-btn" id="add-caption" type="button">${C.icon("plus")} Add at playhead</button>
            </div>
            <div class="caption-list" id="caption-list"></div>
          </section>

          <!-- MEDIA & EFFECTS -->
          <section class="tab-panel" data-panel="media" id="panel-media" role="tabpanel">
            <div class="panel-head">
              <div>
                <span class="panel-kicker">MEDIA & EFFECTS</span>
                <h2>Your asset bin</h2>
              </div>
              <span class="section-count" id="media-count"></span>
            </div>

            <label class="search-box">
              ${C.icon("search")}
              <input type="search" id="media-search" placeholder="Search clips, audio, effects…" aria-label="Search media">
            </label>

            <div class="filter-chips" id="media-filters">
              <button class="filter-chip is-active" data-filter="all" type="button">All</button>
              <button class="filter-chip" data-filter="AI" type="button">AI</button>
              <button class="filter-chip" data-filter="Stock" type="button">Stock</button>
              <button class="filter-chip" data-filter="Audio" type="button">Audio</button>
            </div>

            <div class="media-grid" id="media-grid"></div>

            <div class="section-bar">
              <span>Text overlays</span>
              <span class="field-hint">Click to add</span>
            </div>
            <div class="text-preset-grid" id="text-presets">
              ${C.TEXT_PRESETS.map((preset) => `
                <button class="text-preset" data-text-preset="${preset.id}" type="button">
                  <span class="text-preset-sample ${preset.style}">${C.escapeHtml(preset.text)}</span>
                  <span class="text-preset-name">${C.escapeHtml(preset.name)}</span>
                </button>
              `).join("")}
            </div>

            <div class="section-bar"><span>Transitions</span><span class="field-hint">Applies to selected clip</span></div>
            <div class="effect-chip-grid" id="transition-grid">
              ${C.TRANSITIONS.map((transition) => `
                <button class="effect-chip" data-transition="${transition.id}" type="button">
                  <span class="effect-glyph">${transition.icon}</span>${C.escapeHtml(transition.name)}
                </button>
              `).join("")}
            </div>

            <div class="section-bar"><span>Looks & filters</span><span class="field-hint" id="filter-target"></span></div>
            <div class="filter-grid" id="filter-grid">
              ${C.FILTERS.map((filter) => `
                <button class="look-chip" data-filter-look="${filter.id}" type="button">
                  <span class="look-swatch look-${filter.id}"></span>${C.escapeHtml(filter.name)}
                </button>
              `).join("")}
            </div>

            <div class="speed-card">
              <div class="speed-head">
                <span>Clip speed</span>
                <strong id="speed-value">1.0×</strong>
              </div>
              <input type="range" id="speed-range" min="0.5" max="2" step="0.05" value="1" aria-label="Clip speed">
              <div class="speed-ticks"><span>0.5×</span><span>1×</span><span>1.5×</span><span>2×</span></div>
            </div>
          </section>
        </div>
      `;

      this.tabs = [...this.el.querySelectorAll(".sidebar-tab")];
      this.panels = [...this.el.querySelectorAll(".tab-panel")];
      this.prompt = this.el.querySelector("#ai-prompt");
      this.promptCount = this.el.querySelector("#prompt-count");
      this.generateBtn = this.el.querySelector("#generate-btn");
      this.generationSlot = this.el.querySelector("#generation-slot");
      this.storyResult = this.el.querySelector("#story-result");
      this.recentGrid = this.el.querySelector("#ai-recent");
      this.clipBody = this.el.querySelector("#clip-panel-body");
      this.captionScript = this.el.querySelector("#caption-script");
      this.captionList = this.el.querySelector("#caption-list");
      this.transcriptionSlot = this.el.querySelector("#transcription-slot");
      this.mediaGrid = this.el.querySelector("#media-grid");
      this.mediaSearch = this.el.querySelector("#media-search");
      this.speedRange = this.el.querySelector("#speed-range");
      this.speedValue = this.el.querySelector("#speed-value");
      this.captionCount = this.el.querySelector("#caption-count");
      this.captionToggle = this.el.querySelector("#captions-toggle");
      this.captionStyleGrid = this.el.querySelector("#caption-style-grid");

      this.captionScript.value = this.store.state.project.script;
      this._updatePromptCount();
    }

    _bind() {
      this.tabs.forEach((tab) => {
        tab.addEventListener("click", () => {
          this.store.setTab(tab.dataset.tab);
          if (window.innerWidth <= 900) document.body.classList.remove("sidebar-open");
        });
      });

      /* AI generator */
      this.prompt.addEventListener("input", () => this._updatePromptCount());
      this.el.querySelector("#enhance-prompt").addEventListener("click", () => {
        const value = this.prompt.value.trim();
        if (!value) {
          C.toast("Write a short prompt first", { type: "warn" });
          this.prompt.focus();
          return;
        }
        if (!/cinematic|volumetric|shallow depth/i.test(value)) {
          this.prompt.value = `${value.replace(/[.,]$/, "")}, cinematic lighting, shallow depth of field, volumetric haze, subtle film grain`;
        }
        this._updatePromptCount();
        C.toast("Prompt enhanced", { type: "success" });
      });

      this.el.querySelector("#prompt-suggestions").addEventListener("click", (event) => {
        const chip = event.target.closest("[data-prompt]");
        if (!chip) return;
        this.prompt.value = chip.dataset.prompt;
        this._updatePromptCount();
        this.prompt.focus();
      });

      this.el.querySelector("#style-grid").addEventListener("click", (event) => {
        const card = event.target.closest("[data-style]");
        if (!card) return;
        this.store.updateUI({ generationStyle: card.dataset.style });
      });

      this.el.querySelector("#ai-aspect").addEventListener("click", (event) => {
        const button = event.target.closest("[data-value]");
        if (!button) return;
        this.store.updateUI({ generationAspect: button.dataset.value });
      });

      this.el.querySelector("#ai-duration").addEventListener("click", (event) => {
        const button = event.target.closest("[data-value]");
        if (!button) return;
        this.store.updateUI({ generationDuration: Number(button.dataset.value) });
      });

      this.generateBtn.addEventListener("click", () => this.generate());

      this.clipBody.addEventListener("change", (event) => {
        const input = event.target.closest("#clip-upload");
        if (input) this._handleClipUpload(event);
      });

      /* Clip studio — delegated because the panel is re-rendered */
      this.clipBody.addEventListener("click", (event) => {
        const action = event.target.closest("[data-action]");
        if (action) {
          this._clipAction(action.dataset.action);
          return;
        }
        const source = event.target.closest("[data-source-id]");
        if (source) {
          const media = this.store.state.project.media.find((item) => item.id === source.dataset.sourceId);
          if (!media) return;
          const existing = this.store.state.project.clips.find((clip) => clip.mediaId === media.id);
          if (existing) this.store.select("clip", existing.id);
          else this.store.addMediaToTimeline(media.id);
        }
      });

      this.clipBody.addEventListener("input", (event) => {
        const input = event.target.closest("[data-trim]");
        if (!input) return;
        const clip = this._trimTarget();
        if (!clip) return;
        const field = input.dataset.trim === "start" ? "trimStart" : "trimEnd";
        this.store.updateClip(clip.id, { [field]: Number(input.value) }, { source: "trim-slider" });
        this._syncTrimReadout(clip.id);
      });

      this.clipBody.addEventListener("change", (event) => {
        if (event.target.closest("[data-trim]")) this.renderClipPanel();
      });

      /* Captions */
      this.captionToggle.addEventListener("change", () => {
        this.store.toggleCaptions(this.captionToggle.checked);
      });

      this.captionScript.addEventListener("input", () => {
        this.store.state.project.script = this.captionScript.value;
      });

      this.el.querySelector("#generate-captions").addEventListener("click", () => this.generateCaptions());
      this.captionStyleGrid.addEventListener("click", (event) => {
        const card = event.target.closest("[data-caption-style]");
        if (card) this.store.setCaptionStyle(card.dataset.captionStyle);
      });

      this.el.querySelector("#add-caption").addEventListener("click", () => {
        this.store.addCaptionAtPlayhead({ text: "New caption" });
      });

      this.captionList.addEventListener("click", (event) => {
        const row = event.target.closest("[data-caption-id]");
        if (!row) return;
        if (event.target.closest("[data-delete-caption]")) {
          this.store.select("caption", row.dataset.captionId);
          this.store.deleteSelection();
          return;
        }
        this.store.select("caption", row.dataset.captionId);
      });

      this.captionList.addEventListener("input", (event) => {
        const row = event.target.closest("[data-caption-id]");
        if (!row) return;
        const field = event.target.dataset.captionField;
        if (!field) return;
        const value = field === "text" ? event.target.value : Number(event.target.value);
        this.store.updateCaption(row.dataset.captionId, { [field]: value }, {
          source: field === "text" ? "caption-text" : "caption-time"
        });
      });

      /* Media & effects */
      this.mediaSearch.addEventListener("input", () => {
        this.store.updateUI({ mediaSearch: this.mediaSearch.value });
      });

      this.el.querySelector("#media-filters").addEventListener("click", (event) => {
        const chip = event.target.closest("[data-filter]");
        if (chip) this.store.updateUI({ mediaFilter: chip.dataset.filter });
      });

      this.mediaGrid.addEventListener("click", (event) => {
        const card = event.target.closest("[data-media-id]");
        if (card) this.store.addMediaToTimeline(card.dataset.mediaId);
      });

      this.el.querySelector("#text-presets").addEventListener("click", (event) => {
        const button = event.target.closest("[data-text-preset]");
        if (!button) return;
        const preset = C.TEXT_PRESETS.find((item) => item.id === button.dataset.textPreset);
        if (preset) this.store.addTitlePreset(preset);
      });

      this.el.querySelector("#transition-grid").addEventListener("click", (event) => {
        const button = event.target.closest("[data-transition]");
        if (!button) return;
        const selected = this.store.selected;
        if (!selected || selected.type !== "clip") {
          C.toast("Select a video clip to apply a transition", { type: "warn" });
          return;
        }
        this.store.updateClip(selected.item.id, { transition: button.dataset.transition }, { source: "media-effect" });
        C.toast(`${button.textContent.trim()} transition applied`, { type: "success" });
      });

      this.el.querySelector("#filter-grid").addEventListener("click", (event) => {
        const button = event.target.closest("[data-filter-look]");
        if (!button) return;
        const selected = this.store.selected;
        if (!selected || selected.type !== "clip") {
          C.toast("Select a video clip to apply a look", { type: "warn" });
          return;
        }
        this.store.updateClip(selected.item.id, { filter: button.dataset.filterLook }, { source: "media-effect" });
        this._syncEffectStates();
      });

      this.speedRange.addEventListener("input", () => {
        const selected = this.store.selected;
        this.speedValue.textContent = `${Number(this.speedRange.value).toFixed(1)}×`;
        if (!selected || selected.type !== "clip") return;
        this.store.updateClip(selected.item.id, { speed: Number(this.speedRange.value) }, { source: "media-effect" });
      });
    }

    /* -------------------------------------------------------------- state sync */

    onState(state, kind, detail) {
      if (kind === "time") {
        this._syncLiveCaption();
        return;
      }
      if (kind === "play") return;

      if (kind === "project") {
        if (this._quietSources.has(detail.source)) {
          this._syncLightProjectState();
          return;
        }
        this.sync(state);
        return;
      }

      if (kind === "selection") {
        this._syncSelection();
        if (state.ui.activeTab === "clip") this.renderClipPanel();
        return;
      }

      if (kind === "generation") {
        this.renderGeneration();
        this._syncGenerateButton();
        return;
      }

      if (kind === "transcription") {
        this.renderTranscription();
        return;
      }

      if (kind === "detection") {
        this.onDetectionUpdate();
        return;
      }

      if (kind === "ui") {
        this.sync(state);
        return;
      }

      if (kind === "export") return;
    }

    sync(state) {
      const { project, ui } = state;

      this.tabs.forEach((tab) => {
        const active = tab.dataset.tab === ui.activeTab;
        tab.classList.toggle("is-active", active);
        tab.setAttribute("aria-selected", String(active));
      });
      this.panels.forEach((panel) => {
        panel.classList.toggle("is-active", panel.dataset.panel === ui.activeTab);
      });

      this.el.querySelectorAll("[data-style]").forEach((card) => {
        const active = card.dataset.style === ui.generationStyle;
        card.classList.toggle("is-active", active);
        card.setAttribute("aria-pressed", String(active));
      });

      this.el.querySelectorAll("#ai-aspect [data-value]").forEach((button) => {
        button.classList.toggle("is-active", button.dataset.value === ui.generationAspect);
      });
      this.el.querySelectorAll("#ai-duration [data-value]").forEach((button) => {
        button.classList.toggle("is-active", Number(button.dataset.value) === ui.generationDuration);
      });

      this.captionScript.value = project.script;
      this.captionToggle.checked = project.captionsEnabled;
      this._syncGenerateButton();
      this._syncEffectStates();
      this._syncStyleStates();
      this._syncFilterChips();
      this.renderRecent();
      this.renderClipPanel();
      this.renderCaptions();
      this.renderMediaGrid();
      this.renderGeneration();
      this.renderTranscription();
      this._syncSelection();
    }

    _syncLightProjectState() {
      const { project } = this.store.state;
      this.captionToggle.checked = project.captionsEnabled;
      this._syncStyleStates();
      this._syncEffectStates();
      this._syncSelection();
    }

    _syncSelection() {
      const { selection } = this.store.state.ui;
      this.captionList.querySelectorAll("[data-caption-id]").forEach((row) => {
        row.classList.toggle("is-selected", selection?.type === "caption" && selection.id === row.dataset.captionId);
      });

      const selected = this.store.selected;
      if (selected?.type === "clip") {
        this.speedRange.value = selected.item.speed || 1;
        this.speedRange.disabled = false;
        this.speedValue.textContent = `${Number(selected.item.speed || 1).toFixed(1)}×`;
        this.el.querySelector("#filter-target").textContent = selected.item.name;
      } else {
        this.speedRange.disabled = true;
        this.speedValue.textContent = "—";
        this.el.querySelector("#filter-target").textContent = "No clip selected";
      }
      this._syncFilterChips();
    }

    _syncEffectStates() {
      const selected = this.store.selected;
      const clip = selected?.type === "clip" ? selected.item : null;
      this.el.querySelectorAll("[data-transition]").forEach((button) => {
        button.classList.toggle("is-active", clip?.transition === button.dataset.transition);
      });
      this.el.querySelectorAll("[data-filter-look]").forEach((button) => {
        button.classList.toggle("is-active", clip?.filter === button.dataset.filterLook);
      });
      this.speedRange.value = clip?.speed || 1;
      this.speedRange.disabled = !clip;
      this.speedValue.textContent = clip ? `${Number(clip.speed || 1).toFixed(1)}×` : "—";
      const target = this.el.querySelector("#filter-target");
      if (target) target.textContent = clip ? clip.name : "No clip selected";
    }

    _syncStyleStates() {
      const { project } = this.store.state;
      this.captionStyleGrid.querySelectorAll("[data-caption-style]").forEach((card) => {
        const active = card.dataset.captionStyle === project.captionStyle;
        card.classList.toggle("is-active", active);
        card.setAttribute("aria-pressed", String(active));
      });
    }

    _syncFilterChips() {
      const { mediaFilter } = this.store.state.ui;
      this.el.querySelectorAll("#media-filters [data-filter]").forEach((chip) => {
        chip.classList.toggle("is-active", chip.dataset.filter === mediaFilter);
      });
    }

    _syncGenerateButton() {
      const generating = Boolean(this.store.state.ui.generation);
      this.generateBtn.disabled = generating;
      this.generateBtn.classList.toggle("is-loading", generating);
      this.generateBtn.querySelector(".generate-label").textContent = generating ? "Rendering clip" : "Generate clip";
      this.generateBtn.querySelector(".generate-meta").textContent = generating ? "In queue" : "~12s";
    }

    _syncLiveCaption() {
      const time = this.store.state.ui.currentTime;
      this.captionList.querySelectorAll("[data-caption-id]").forEach((row) => {
        const caption = this.store.state.project.captions.find((item) => item.id === row.dataset.captionId);
        row.classList.toggle("is-live", Boolean(caption && time >= caption.start && time < caption.end));
      });
    }

    /* ---------------------------------------------------------------- AI render */

    _updatePromptCount() {
      this.promptCount.textContent = `${this.prompt.value.length} / 420`;
    }

    _handleClipUpload(event) {
      const file = event.target.files?.[0];
      if (file) {
        const media = {
          id: C.uid("med"),
          name: file.name.replace(/\.[^.]+$/, ""),
          type: "Stock",
          scene: "city",
          palette: C.scenePalette("city"),
          duration: 7.2,
          aspect: "9:16",
          prompt: `Uploaded clip · ${file.name}`,
          createdAt: "Just now"
        };
        this.store.updateProject((project) => {
          project.media.push(media);
        }, { source: "upload" });
        this.store.addMediaToTimeline(media.id);
        C.toast(`Uploaded clip “${media.name}” added to timeline`, { type: "success" });
      }
      event.target.value = "";
    }

    async generate() {
      if (this._generating) return;
      const prompt = this.prompt.value.trim();
      if (!prompt) {
        C.toast("Describe the clip you want to generate", { type: "warn" });
        this.prompt.focus();
        return;
      }
      const ui = this.store.state.ui;
      const payload = {
        prompt,
        styleId: ui.generationStyle,
        duration: ui.generationDuration,
        aspect: ui.generationAspect
      };

      this._generating = true;
      this.store.updateUI({
        generation: {
          ...payload,
          progress: 5,
          stage: "Writing Roblox story & rendering video...",
          detail: "Gemini is drafting the 3-scene script"
        }
      }, "generation");

      try {
        const asset = await C.services.generateAIVideo(payload, (progress) => {
          this.store.updateUI({
            generation: { ...payload, ...progress }
          }, "generation");
        });
        this.storyResult = asset.story || null;
        this.store.updateUI({ generation: null }, "generation");
        this.store.addGeneratedAsset(asset);
        this.renderRecent();
        this.renderStoryResult();
      } catch (error) {
        console.error(error);
        this.store.updateUI({ generation: null }, "generation");
        const message = error?.message || "Generation failed. Please try again.";
        C.toast(message, { type: "error", duration: 6500 });
      } finally {
        this._generating = false;
      }
    }

    renderGeneration() {
      const job = this.store.state.ui.generation;
      if (!job) {
        this.generationSlot.innerHTML = `
          <div class="render-idle">
            <span class="render-idle-orb">${C.icon("sparkles")}</span>
            <div><strong>Render queue is clear</strong><small>Your generated clips land here.</small></div>
          </div>
        `;
        return;
      }
      const preset = C.STYLE_PRESETS.find((item) => item.id === job.styleId) || C.STYLE_PRESETS[0];
      this.generationSlot.innerHTML = `
        <div class="generation-card">
          <div class="generation-thumb scene-${preset.scene}" style="${C.sceneStyle(preset.scene)}">
            <span class="render-scan"></span>
            <span class="render-badge">RENDERING</span>
          </div>
          <div class="generation-body">
            <div class="generation-top">
              <strong>${C.escapeHtml(job.stage || "Rendering")}</strong>
              <span>${job.progress || 0}%</span>
            </div>
            <div class="progress-track"><span style="width:${job.progress || 0}%"></span></div>
            <div class="generation-detail">${C.escapeHtml(job.detail || "Preparing scene")}</div>
            <div class="generation-meta">
              <span>${C.escapeHtml(preset.name)}</span><span>${job.duration}s</span><span>${C.escapeHtml(job.aspect)}</span>
            </div>
          </div>
        </div>
      `;
    }

    renderStoryResult() {
      if (!this.storyResult) {
        this.storyResult.innerHTML = "";
        return;
      }
      const story = this.storyResult;
      this.storyResult.innerHTML = `
        <div class="story-result-card">
          <div class="story-result-head">
            <span class="story-result-kicker">GENERATED STORY</span>
            <span class="story-result-badge">3 SCENES</span>
          </div>
          <h3>${C.escapeHtml(story.story_title || "Roblox Story")}</h3>
          <pre class="story-script">${C.escapeHtml(story.narration_script || "")}</pre>
          ${story.audio_url ? `<audio class="story-audio" controls preload="metadata" src="${C.escapeHtml(story.audio_url)}"></audio>` : ""}
          <video class="story-video" controls playsinline preload="metadata" src="${C.escapeHtml(story.video_url || "")}"></video>
          <div class="story-actions">
            <a class="story-download" href="${C.escapeHtml(story.video_url || "#")}" download="roblox-story.mp4">
              ${C.icon("download")} Download MP4
            </a>
            <span class="story-source">${C.escapeHtml(story.space || "Hugging Face")}</span>
          </div>
        </div>
      `;
    }

    renderRecent() {
      const recent = this.store.state.project.media.filter((media) => media.type === "AI").slice(0, 4);
      this.el.querySelector("#recent-count").textContent = `${recent.length}`;
      this.recentGrid.innerHTML = recent.map((media) => `
        <button class="recent-card" data-media-id="${media.id}" type="button" title="Add ${C.escapeHtml(media.name)} to timeline">
          <span class="recent-art scene-${media.scene}" style="${C.sceneStyle(media.scene, media.palette)}">
            <span class="recent-plus">${C.icon("plus")}</span>
          </span>
          <span class="recent-name">${C.escapeHtml(media.name)}</span>
          <span class="recent-duration">${media.duration.toFixed(1)}s</span>
        </button>
      `).join("");
    }

    /* -------------------------------------------------------------- clip studio */

    _trimTarget() {
      const selected = this.store.selected;
      if (selected?.type === "clip") return selected.item;
      return this.store.activeClip || this.store.state.project.clips[0] || null;
    }

    renderClipPanel() {
      const clip = this._trimTarget();
      if (!clip) {
        this.clipBody.innerHTML = `<div class="empty-state">${C.icon("film")}<strong>No clip selected</strong><p>Add a clip from Media or generate one with AI.</p></div>`;
        return;
      }
      const media = this.store.state.project.media.find((item) => item.id === clip.mediaId);
      const inPct = (clip.trimStart / clip.sourceDuration) * 100;
      const outPct = (clip.trimEnd / clip.sourceDuration) * 100;
      const isSelected = this.store.state.ui.selection?.type === "clip" && this.store.state.ui.selection.id === clip.id;

      this.clipBody.innerHTML = `
        <div class="clip-preview-card ${isSelected ? "is-selected" : ""}">
          <div class="clip-art scene-${clip.scene}" style="${C.sceneStyle(clip.scene, clip.palette)}">
            <span class="clip-art-vignette"></span>
            <span class="clip-art-badge">${clip.generated ? "AI" : "STOCK"}</span>
            <span class="clip-art-time">${clip.duration.toFixed(1)}s</span>
            <span class="clip-art-title">${C.escapeHtml(clip.name)}</span>
          </div>
          <div class="clip-info">
            <div>
              <strong>${C.escapeHtml(clip.name)}</strong>
              <small>${C.escapeHtml(media?.prompt || "Timeline clip")}</small>
            </div>
            <span class="tiny-pill">${clip.filter === "none" ? "RAW" : clip.filter.toUpperCase()}</span>
          </div>
        </div>

        <div class="trim-card">
          <div class="section-bar compact">
            <span>Trim range</span>
            <span class="mono-readout" id="trim-readout">${clip.trimStart.toFixed(1)}s – ${clip.trimEnd.toFixed(1)}s</span>
          </div>
          <div class="trim-visual">
            <span class="trim-out" style="left:${inPct}%;width:${Math.max(0, outPct - inPct)}%"></span>
            <span class="trim-handle left" style="left:${inPct}%"></span>
            <span class="trim-handle right" style="left:${outPct}%"></span>
          </div>
          <label class="range-field">
            <span>In point <b>${clip.trimStart.toFixed(1)}s</b></span>
            <input type="range" data-trim="start" min="0" max="${clip.sourceDuration}" step="0.1" value="${clip.trimStart}">
          </label>
          <label class="range-field">
            <span>Out point <b>${clip.trimEnd.toFixed(1)}s</b></span>
            <input type="range" data-trim="end" min="0" max="${clip.sourceDuration}" step="0.1" value="${clip.trimEnd}">
          </label>
          <div class="trim-foot">
            <span>Source ${clip.sourceDuration.toFixed(1)}s</span>
            <span>Speed ${Number(clip.speed || 1).toFixed(1)}×</span>
          </div>
        </div>

        <div class="clip-actions">
          <button class="tool-action primary" data-action="split" type="button">${C.icon("scissors")} Split at playhead</button>
          <button class="tool-action" data-action="detect-highlights" type="button">${C.icon("spark")} Viral highlights</button>
          <button class="tool-action" data-action="detect-scenes" type="button">${C.icon("layers")} Detect scenes</button>
          <button class="tool-action" data-action="clean-silence" type="button">${C.icon("mic")} Clean silence</button>
        </div>

        <div id="detection-slot">${this._detectionMarkup(clip)}</div>

        <div class="section-bar"><span>Source media</span><span class="field-hint">Click to add</span></div>
        <div class="source-list">
          ${this.store.state.project.media.map((item) => {
            const onTimeline = this.store.state.project.clips.some((entry) => entry.mediaId === item.id);
            return `
              <button class="source-item ${onTimeline ? "is-used" : ""}" data-source-id="${item.id}" type="button">
                <span class="source-art scene-${item.scene}" style="${C.sceneStyle(item.scene, item.palette)}"></span>
                <span class="source-copy">
                  <strong>${C.escapeHtml(item.name)}</strong>
                  <small>${item.type} · ${item.duration.toFixed(1)}s</small>
                </span>
                <span class="source-state">${onTimeline ? C.icon("check") : C.icon("plus")}</span>
              </button>
            `;
          }).join("")}
        </div>

        <div class="source-upload-row">
          <button class="tool-action primary" data-action="upload" type="button" id="upload-clip-btn">
            ${C.icon("upload")} Upload clip
          </button>
          <input type="file" id="clip-upload" accept="video/*,.mov,.mkv,.mp4" hidden>
        </div>
      `;
    }

    _syncTrimReadout(clipId) {
      const clip = this.store.state.project.clips.find((item) => item.id === clipId);
      if (!clip) return;
      const readout = this.clipBody.querySelector("#trim-readout");
      if (readout) readout.textContent = `${clip.trimStart.toFixed(1)}s – ${clip.trimEnd.toFixed(1)}s`;
      const visual = this.clipBody.querySelector(".trim-visual");
      if (visual) {
        const inPct = (clip.trimStart / clip.sourceDuration) * 100;
        const outPct = (clip.trimEnd / clip.sourceDuration) * 100;
        const out = visual.querySelector(".trim-out");
        const left = visual.querySelector(".trim-handle.left");
        const right = visual.querySelector(".trim-handle.right");
        if (out) { out.style.left = `${inPct}%`; out.style.width = `${Math.max(0, outPct - inPct)}%`; }
        if (left) left.style.left = `${inPct}%`;
        if (right) right.style.left = `${outPct}%`;
      }
    }

    _detectionMarkup(clip) {
      const detection = this.store.state.ui.detection;
      if (!detection || detection.clipId !== clip.id) return "";
      if (detection.status === "loading") {
        return `
          <div class="detection-card is-loading">
            <span class="mini-spinner"></span>
            <div><strong>Scanning clip…</strong><small>Finding ${detection.mode === "highlights" ? "high-energy hooks" : "shot boundaries"}</small></div>
          </div>
        `;
      }
      if (!detection.items?.length) return "";
      return `
        <div class="detection-card">
          <div class="detection-head">
            <strong>${detection.mode === "highlights" ? "Viral moments found" : "Scene cuts found"}</strong>
            <span>${detection.items.length} marks</span>
          </div>
          <div class="detection-list">
            ${detection.items.map((item, index) => `
              <div class="detection-row">
                <span class="detection-index">${String(index + 1).padStart(2, "0")}</span>
                <span class="detection-label">${C.escapeHtml(item.label)}</span>
                <span class="detection-score">${item.score}%</span>
              </div>
            `).join("")}
          </div>
          <button class="detection-apply" data-action="apply-detection" type="button">
            ${C.icon("scissors")} Split into ${detection.items.length} segments
          </button>
        </div>
      `;
    }

    async _clipAction(action) {
      const clip = this._trimTarget();
      if (!clip) {
        if (action === "upload") this.el.querySelector("#clip-upload")?.click();
        return;
      }
      if (action === "upload") {
        this.el.querySelector("#clip-upload")?.click();
        return;
      }
      if (action === "split") {
        this.store.select("clip", clip.id);
        this.store.splitAtPlayhead();
        return;
      }
      if (action === "clean-silence") {
        C.toast("No dead air detected — clip is already tight", { type: "success" });
        return;
      }
      if (action === "detect-highlights" || action === "detect-scenes") {
        const mode = action === "detect-highlights" ? "highlights" : "scenes";
        this.store.updateUI({
          detection: { status: "loading", clipId: clip.id, mode, items: [] }
        }, "detection");
        this.clipBody.querySelector("#detection-slot").innerHTML = this._detectionMarkup(clip);
        const items = await C.services.detectScenes(clip, mode);
        this.store.updateUI({
          detection: { status: "ready", clipId: clip.id, mode, items }
        }, "detection");
        return;
      }
      if (action === "apply-detection") {
        const detection = this.store.state.ui.detection;
        if (!detection?.items?.length) return;
        const times = detection.items
          .slice(1)
          .map((item) => item.at)
          .filter((time) => time > clip.start && time < clip.start + clip.duration);
        this.store.splitClipAtTimes(clip.id, times);
        this.store.updateUI({ detection: null }, "detection");
        C.toast(`Clip split into ${times.length + 1} segments`, { type: "success" });
      }
    }

    onDetectionUpdate() {
      const clip = this._trimTarget();
      const slot = this.clipBody.querySelector("#detection-slot");
      if (clip && slot) slot.innerHTML = this._detectionMarkup(clip);
    }

    /* ---------------------------------------------------------------- captions */

    async generateCaptions() {
      if (this._transcribing) return;
      const script = this.captionScript.value.trim();
      if (!script) {
        C.toast("Add a script or transcript first", { type: "warn" });
        this.captionScript.focus();
        return;
      }
      this._transcribing = true;
      this.store.updateUI({
        transcription: { status: "running", progress: 0, stage: "Preparing", detail: "" }
      }, "transcription");

      // Real transcription needs a real audio file: the AI narration track
      // (or an AI clip's voiceover) is what faster-whisper listens to.
      const project = this.store.state.project;
      const voiceTrack = (project.audio || []).find((track) => track.src || track.audioUrl);
      const mediaAudio = (project.media || []).find((item) => item.audioUrl);
      const audioUrl =
        (voiceTrack && (voiceTrack.src || voiceTrack.audioUrl)) ||
        (mediaAudio && mediaAudio.audioUrl) ||
        null;

      try {
        const captions = await C.services.transcribeAndCaption(
          {
            script,
            audioUrl,
            availableDuration: this.store.duration - 0.8
          },
          (progress) => {
            this.store.updateUI({ transcription: { status: "running", ...progress } }, "transcription");
          }
        );
        this.store.updateProject((project) => {
          const overlays = project.captions.filter((caption) => caption.kind === "title");
          project.captions = [...overlays, ...captions];
        }, { source: "transcribe" });
        this.store.updateUI({
          transcription: { status: "done", progress: 100, stage: "Complete", detail: `${captions.length} captions timed` }
        }, "transcription");
        C.toast(`${captions.length} captions generated`, { type: "success" });
      } catch (error) {
        console.error(error);
        this.store.updateUI({ transcription: null }, "transcription");
        C.toast(`Caption generation failed - ${error.message}`, { type: "error" });
      } finally {
        this._transcribing = false;
        this.el.querySelector("#generate-captions").disabled = false;
      }
    }

    renderTranscription() {
      const job = this.store.state.ui.transcription;
      const button = this.el.querySelector("#generate-captions");
      if (!job) {
        this.transcriptionSlot.innerHTML = "";
        button.disabled = false;
        button.querySelector(".caption-generate-label").textContent = "Generate captions";
        return;
      }
      button.disabled = job.status === "running";
      button.querySelector(".caption-generate-label").textContent = job.status === "running" ? "Transcribing…" : "Regenerate captions";
      if (job.status === "running") {
        this.transcriptionSlot.innerHTML = `
          <div class="transcription-card">
            <div class="transcription-row">
              <span class="mini-spinner"></span>
              <strong>${C.escapeHtml(job.stage)}</strong>
              <span>${job.progress || 0}%</span>
            </div>
            <div class="progress-track"><span style="width:${job.progress || 0}%"></span></div>
            <small>${C.escapeHtml(job.detail || "Processing audio")}</small>
          </div>
        `;
      } else {
        this.transcriptionSlot.innerHTML = `
          <div class="transcription-card is-done">
            ${C.icon("check")}
            <div><strong>${C.escapeHtml(job.stage)}</strong><small>${C.escapeHtml(job.detail)}</small></div>
          </div>
        `;
      }
    }

    renderCaptions() {
      const { project, ui } = this.store.state;
      const captions = [...project.captions].sort((a, b) => a.start - b.start);
      this.captionCount.textContent = `${captions.length}`;
      this._syncStyleStates();

      if (!captions.length) {
        this.captionList.innerHTML = `
          <div class="empty-state compact">
            ${C.icon("captions")}
            <strong>No captions yet</strong>
            <p>Generate them from your script, or add one at the playhead.</p>
          </div>
        `;
        return;
      }

      const time = ui.currentTime;
      this.captionList.innerHTML = captions.map((caption, index) => {
        const selected = ui.selection?.type === "caption" && ui.selection.id === caption.id;
        const live = time >= caption.start && time < caption.end;
        const accent = caption.kind === "title" ? "var(--cyan)" : "var(--violet)";
        return `
          <div class="caption-row ${selected ? "is-selected" : ""} ${live ? "is-live" : ""}" data-caption-id="${caption.id}">
            <div class="caption-row-top">
              <span class="caption-index" style="--accent:${accent}">${String(index + 1).padStart(2, "0")}</span>
              <div class="caption-times">
                <input type="number" data-caption-field="start" min="0" step="0.1" value="${caption.start.toFixed(1)}" aria-label="Caption start time">
                <span>→</span>
                <input type="number" data-caption-field="end" min="0" step="0.1" value="${caption.end.toFixed(1)}" aria-label="Caption end time">
              </div>
              ${caption.kind === "title" ? `<span class="caption-kind">TEXT</span>` : ""}
              <button class="caption-delete" data-delete-caption type="button" title="Delete caption" aria-label="Delete caption">${C.icon("trash")}</button>
            </div>
            <textarea class="caption-text-input" data-caption-field="text" rows="2" spellcheck="false" aria-label="Caption text">${C.escapeHtml(caption.text)}</textarea>
          </div>
        `;
      }).join("");
      this._syncLiveCaption();
    }

    /* ------------------------------------------------------------- media/effects */

    renderMediaGrid() {
      const { project, ui } = this.store.state;
      const all = [...project.media, ...C.AUDIO_LIBRARY];
      const search = (ui.mediaSearch || "").toLowerCase();
      const filtered = all.filter((media) => {
        const matchesFilter = ui.mediaFilter === "all" || media.type === ui.mediaFilter;
        const matchesSearch = !search || media.name.toLowerCase().includes(search) || (media.prompt || media.mood || "").toLowerCase().includes(search);
        return matchesFilter && matchesSearch;
      });
      this.el.querySelector("#media-count").textContent = `${filtered.length} assets`;
      this.mediaSearch.value = ui.mediaSearch || "";
      this._syncFilterChips();

      if (!filtered.length) {
        this.mediaGrid.innerHTML = `<div class="empty-state compact" style="grid-column:1/-1">${C.icon("search")}<strong>No assets found</strong><p>Try another search.</p></div>`;
        return;
      }

      this.mediaGrid.innerHTML = filtered.map((media) => {
        const isAudio = media.type === "Audio";
        const art = isAudio
          ? `<span class="media-audio-art" style="--audio-color:${media.color || "#22d3ee"}">${Array.from({ length: 18 }, (_, index) => `<i style="height:${18 + ((index * 13 + (media.bpm || 80)) % 70)}%"></i>`).join("")}</span>`
          : `<span class="media-art scene-${media.scene}" style="${C.sceneStyle(media.scene, media.palette)}"><span class="media-art-shine"></span></span>`;
        return `
          <button class="media-card" data-media-id="${media.id}" type="button" title="Add to timeline">
            <span class="media-thumb">
              ${art}
              <span class="media-type">${media.type}</span>
              <span class="media-add">${C.icon("plus")}</span>
              <span class="media-duration">${media.duration.toFixed(1)}s</span>
            </span>
            <span class="media-copy">
              <strong>${C.escapeHtml(media.name)}</strong>
              <small>${C.escapeHtml(media.mood || media.prompt || "Timeline clip")}</small>
            </span>
          </button>
        `;
      }).join("");
    }

    /* --------------------------------------------------------------- utilities */

    _clipActionPlaceholder() {}
  }

  C.LeftSidebar = LeftSidebar;
})();
