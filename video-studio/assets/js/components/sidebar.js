/* ==========================================================================
   LeftSidebar — AI generation, media/trim, captions and effects panels
   ========================================================================== */
(function (VS) {
  "use strict";
  const { icon, esc, fmtTime, fmtShort, uid, clamp } = VS.util;
  const ui = () => VS.store.state.ui;
  const project = () => VS.store.state.project;

  const TABS = [
    { id: "ai", label: "AI Video", icon: "sparkles" },
    { id: "clips", label: "Clips", icon: "film" },
    { id: "captions", label: "Captions", icon: "captions" },
    { id: "effects", label: "Effects", icon: "sliders" }
  ];

  const Sidebar = {
    el: null,
    detecting: false,

    mount(el) {
      this.el = el;
      this.el.addEventListener("click", (event) => this.handleClick(event));
      this.el.addEventListener("input", (event) => this.handleInput(event));
      this.el.addEventListener("change", (event) => this.handleChange(event));
      this.el.addEventListener("dragover", (event) => this.handleDrag(event, true));
      this.el.addEventListener("dragleave", (event) => this.handleDrag(event, false));
      this.el.addEventListener("drop", (event) => this.handleDrop(event));
      this.el.addEventListener("keydown", (event) => this.handleKeydown(event));
      VS.store.on("structure", () => this.render());
      this.render();
    },

    /* ------------------------------------------------------------- rendering */
    render() {
      if (!this.el) return;
      const state = VS.store.state;
      const tab = state.project.activeTab;
      const credits = state.ui.credits;
      const limit = state.ui.creditLimit;

      this.el.innerHTML = `
        <div class="sidebar-head">
          <div class="panel-tabs" role="tablist" aria-label="Studio tools">
            ${TABS.map((item) => `
              <button type="button" class="panel-tab${tab === item.id ? " is-active" : ""}" role="tab" aria-selected="${tab === item.id}" data-tab="${item.id}">
                ${icon(item.icon)}<span>${item.label}</span>
              </button>`).join("")}
          </div>
        </div>
        <div class="sidebar-body" id="sidebar-body">${this.renderPanel(tab)}</div>
        <div class="sidebar-foot">
          <div class="credits-row">
            <span>${icon("sparkles")} AI credits</span>
            <strong>${credits}<span>/${limit}</span></strong>
          </div>
          <div class="credit-bar"><span style="width:${(credits / limit) * 100}%"></span></div>
          <p>Credits reset in 12 days · <button type="button" class="link-btn" data-action="credits-info">How it works</button></p>
        </div>`;
    },

    renderPanel(tab) {
      if (tab === "clips") return this.renderClips();
      if (tab === "captions") return this.renderCaptions();
      if (tab === "effects") return this.renderEffects();
      return this.renderAI();
    },

    panelHead(title, subtitle, badge) {
      return `
        <div class="panel-head">
          <div><h2>${title}</h2><p>${subtitle}</p></div>
          ${badge ? `<span class="pill pill--violet">${badge}</span>` : ""}
        </div>`;
    },

    mediaThumb(item) {
      return `
        <div class="media-thumb scene-thumb--${item.scene}">
          <span class="media-duration">${fmtShort(item.duration)}</span>
          <span class="media-kind">${item.type === "ai" ? "AI" : item.type === "upload" ? "UPLOAD" : "STOCK"}</span>
          ${item.src ? `<span class="media-play">${icon("play")}</span>` : ""}
        </div>`;
    },

    mediaCard(item, compact) {
      const selected = ui().selectedMediaId === item.id;
      return `
        <article class="media-card${selected ? " is-selected" : ""}${compact ? " media-card--compact" : ""}" data-media-id="${item.id}" tabindex="0" role="button" aria-label="Select ${esc(item.name)}">
          ${this.mediaThumb(item)}
          <div class="media-meta">
            <strong>${esc(item.name)}</strong>
            <span>${VS.SCENE_LABELS[item.scene] || "Clip"}</span>
          </div>
          <button type="button" class="media-add" data-add-media="${item.id}" title="Add to timeline" aria-label="Add ${esc(item.name)} to timeline">${icon("plus")}</button>
        </article>`;
    },

    /* --------------------------------------------------------------- AI panel */
    renderAI() {
      const state = VS.store.state;
      const { ui, project } = state;
      const presets = VS.AI_PRESETS.map((preset) => `
        <button type="button" class="preset-card${ui.aiPreset === preset.id ? " is-active" : ""}" data-preset="${preset.id}">
          <span class="preset-dot" style="background:${preset.gradient}"></span>
          <span>${preset.name}</span>
        </button>`).join("");

      const durations = [5, 10, 15].map((value) => `
        <button type="button" class="seg-btn${ui.aiDuration === value ? " is-active" : ""}" data-ai-duration="${value}">${value}s</button>`).join("");

      const ratios = Object.keys(VS.ASPECTS).map((value) => `
        <button type="button" class="seg-btn${ui.aiAspect === value ? " is-active" : ""}" data-ai-aspect="${value}">${value}</button>`).join("");

      const generated = state.media.filter((item) => item.type === "ai");
      const cost = Math.max(1, Math.ceil(ui.aiDuration / 5));

      return `
        ${this.panelHead("AI Video Generator", "Prompt to camera-ready clip.", "Beta")}
        <label class="field-label" for="ai-prompt">Prompt</label>
        <div class="prompt-box">
          <textarea id="ai-prompt" data-draft="draftPrompt" rows="3" maxlength="400" placeholder="Describe the shot, mood, lens and movement…">${esc(ui.draftPrompt)}</textarea>
          <div class="prompt-meta">
            <span id="prompt-count">${ui.draftPrompt.length}/400</span>
            <button type="button" class="mini-btn" data-action="surprise">${icon("wand")} Surprise me</button>
          </div>
        </div>

        <div class="field-label">Style preset</div>
        <div class="preset-grid">${presets}</div>

        <div class="ai-options">
          <div>
            <div class="field-label">Aspect</div>
            <div class="segmented segmented--sm">${ratios}</div>
          </div>
          <div>
            <div class="field-label">Duration</div>
            <div class="segmented segmented--sm">${durations}</div>
          </div>
        </div>

        <button type="button" class="btn btn-ai btn-block generate-btn" data-action="generate-ai" ${ui.generatingAI ? "disabled" : ""}>
          ${ui.generatingAI
            ? `<span class="spinner" aria-hidden="true"></span><span>Generating…</span>`
            : `${icon("sparkles")}<span>Generate clip</span><span class="credit-cost">${cost} credit${cost > 1 ? "s" : ""}</span>`}
        </button>

        ${ui.generatingAI ? `
          <div class="gen-progress" id="ai-progress">
            <div class="gen-progress-head"><span id="ai-progress-stage">${esc(ui.aiStage || "Warming up the model…")}</span><strong id="ai-progress-pct">${ui.aiProgress}%</strong></div>
            <div class="progress-track"><span id="ai-progress-fill" style="width:${ui.aiProgress}%"></span></div>
            <p class="hint">${icon("sparkles")} Generating scene, motion and lighting.</p>
          </div>` : ""}

        <div class="panel-divider"></div>
        <div class="row-between">
          <span class="field-label">Recent generations</span>
          <span class="muted">${generated.length} clip${generated.length === 1 ? "" : "s"}</span>
        </div>
        <div class="media-grid media-grid--compact">
          ${generated.map((item) => this.mediaCard(item, true)).join("") || `<p class="empty-note">Nothing generated yet. Describe a shot above and hit generate.</p>`}
        </div>

        <p class="integration-note">${icon("info")} Clips are rendered by the editor API with a real text-to-video model.</p>`;
    },

    /* ------------------------------------------------------------ Clips panel */
    renderClips() {
      const state = VS.store.state;
      const selected = state.media.find((item) => item.id === state.ui.selectedMediaId) || null;
      const mediaCards = state.media.map((item) => this.mediaCard(item)).join("");

      let trimPanel = "";
      if (selected) {
        const start = clamp(state.ui.trimStart, 0, selected.duration - 0.5);
        const end = clamp(state.ui.trimEnd, start + 0.5, selected.duration);
        const left = (start / selected.duration) * 100;
        const width = ((end - start) / selected.duration) * 100;
        trimPanel = `
          <div class="trim-panel">
            <div class="row-between">
              <strong>Trim “${esc(selected.name)}”</strong>
              <span class="mono muted">${(end - start).toFixed(1)}s</span>
            </div>
            <div class="trim-track"><span class="trim-range" style="left:${left}%;width:${width}%"></span></div>
            <label class="range-field">
              <span>In point</span><output id="trim-start-out">${start.toFixed(1)}s</output>
              <input type="range" data-trim="start" min="0" max="${selected.duration}" step="0.1" value="${start}">
            </label>
            <label class="range-field">
              <span>Out point</span><output id="trim-end-out">${end.toFixed(1)}s</output>
              <input type="range" data-trim="end" min="0" max="${selected.duration}" step="0.1" value="${end}">
            </label>
            <div class="btn-row">
              <button type="button" class="btn btn-primary btn-sm" data-action="add-trimmed">${icon("plus")} Add to timeline</button>
              <button type="button" class="btn btn-ghost btn-sm" data-action="detect-highlights">${icon("sparkles")} Detect highlights</button>
            </div>
          </div>`;
      }

      const highlights = state.ui.highlights.length ? `
        <div class="highlight-list">
          <div class="field-label">Viral highlights</div>
          ${state.ui.highlights.map((item) => `
            <div class="highlight-row">
              <span class="hl-score">${item.score}%</span>
              <div class="hl-copy"><strong>${item.label}</strong><span>${fmtTime(item.start)} – ${fmtTime(item.end)}</span></div>
              <button type="button" class="mini-btn" data-add-highlight="${item.id}">${icon("plus")} Add</button>
            </div>`).join("")}
        </div>` : "";

      return `
        ${this.panelHead("Clips & Trim", "Your footage, cut to the good part.")}
        <label class="dropzone" id="dropzone" for="file-upload">
          <span class="dropzone-icon">${icon("upload")}</span>
          <strong>Upload a video</strong>
          <span>MP4, MOV or WebM · up to 200 MB</span>
          <input id="file-upload" type="file" accept="video/*" hidden>
        </label>

        <div class="row-between section-gap">
          <span class="field-label">Media bin</span>
          <span class="muted">${state.media.length} items</span>
        </div>
        <div class="media-grid">${mediaCards}</div>
        ${trimPanel}
        ${highlights}
        <p class="integration-note">${icon("info")} Uploads stay in your browser. Swap in object storage for production.</p>`;
    },

    /* --------------------------------------------------------- Captions panel */
    renderCaptions() {
      const state = VS.store.state;
      const enabled = state.project.captionsEnabled;
      const styles = VS.CAPTION_STYLES.map((style) => `
        <button type="button" class="style-card${state.project.captionStyle === style.id ? " is-active" : ""}" data-caption-style="${style.id}">
          <span class="cap-sample cap-sample--${style.id}">${style.sample}</span>
          <span class="style-name">${style.name}</span>
        </button>`).join("");

      const rows = state.captions.map((cap) => `
        <div class="caption-row${state.project.selected && state.project.selected.type === "caption" && state.project.selected.id === cap.id ? " is-selected" : ""}" data-caption-row="${cap.id}">
          <button type="button" class="caption-time" data-caption-seek="${cap.id}" title="Jump to caption">${fmtTime(cap.start)}</button>
          <input class="caption-input" type="text" value="${esc(cap.text)}" data-caption-text="${cap.id}" aria-label="Caption text">
          <button type="button" class="icon-btn icon-btn--xs danger" data-delete-caption="${cap.id}" title="Delete caption" aria-label="Delete caption">${icon("trash")}</button>
        </div>`).join("");

      return `
        ${this.panelHead("Auto Captions", "Word-perfect subtitles, on brand.", `${state.captions.length} lines`)}
        <div class="toggle-row">
          <div><strong>Burn-in captions</strong><span>Show captions on the canvas</span></div>
          <label class="switch">
            <input type="checkbox" data-action="toggle-captions" ${enabled ? "checked" : ""} aria-label="Toggle captions">
            <span class="switch-track"><span class="switch-thumb"></span></span>
          </label>
        </div>

        <div class="field-label">Caption style</div>
        <div class="style-grid">${styles}</div>

        <button type="button" class="btn btn-ai btn-block" data-action="generate-captions" ${state.ui.generatingCaptions ? "disabled" : ""}>
          ${state.ui.generatingCaptions ? `<span class="spinner"></span><span>Transcribing audio…</span>` : `${icon("captions")}<span>Generate from audio</span>`}
        </button>
        <p class="hint hint--center">faster-whisper transcribes the narration in the editor API and returns word-level timings.</p>

        <div class="panel-divider"></div>
        <div class="row-between">
          <span class="field-label">Caption track</span>
          <button type="button" class="mini-btn" data-action="add-caption">${icon("plus")} Add line</button>
        </div>
        <div class="caption-list">
          ${rows || `<p class="empty-note">No captions yet. Generate from audio or add a line at the playhead.</p>`}
        </div>`;
    },

    /* ---------------------------------------------------------- Effects panel */
    renderEffects() {
      const state = VS.store.state;
      const selected = VS.store.selectedItem();
      const clip = selected && selected.type === "clip" ? selected.item : null;
      const filters = VS.FILTERS.map((filter) => `
        <button type="button" class="filter-card${clip && clip.filter === filter.id ? " is-active" : ""}" data-filter="${filter.id}" ${clip ? "" : "disabled"}>
          <span class="filter-swatch" style="filter:${filter.css}"></span>
          <span>${filter.name}</span>
        </button>`).join("");

      const transitions = VS.TRANSITIONS.map((transition) => `
        <option value="${transition}" ${clip && clip.transition === transition ? "selected" : ""}>${transition[0].toUpperCase() + transition.slice(1)}</option>`).join("");

      const audioRows = state.audio.map((track) => `
        <div class="audio-row${state.project.selected && state.project.selected.type === "audio" && state.project.selected.id === track.id ? " is-selected" : ""}" data-audio-id="${track.id}" tabindex="0" role="button" aria-label="Select ${esc(track.name)}">
          <span class="audio-icon">${icon(track.type === "voice" ? "mic" : "music")}</span>
          <span class="audio-copy"><strong>${esc(track.name)}</strong><span>${fmtTime(track.start)} · ${fmtShort(track.duration)}</span></span>
          <button type="button" class="icon-btn icon-btn--xs danger" data-delete-audio="${track.id}" title="Delete audio" aria-label="Delete ${esc(track.name)}">${icon("trash")}</button>
        </div>`).join("");

      return `
        ${this.panelHead("Effects & Audio", "Grade, speed, text and sound.")}
        <div class="field-label">Filters ${clip ? `<span class="muted">· ${esc(clip.name)}</span>` : ""}</div>
        <div class="filter-grid">${filters}</div>
        ${clip ? "" : `<p class="hint">${icon("info")} Select a video clip to grade it.</p>`}

        <div class="field-label">Speed</div>
        <label class="range-field">
          <span>Playback rate</span><output id="speed-out">${clip ? clip.speed.toFixed(1) : "1.0"}x</output>
          <input type="range" data-effect="speed" min="0.5" max="2" step="0.1" value="${clip ? clip.speed : 1}" ${clip ? "" : "disabled"}>
        </label>

        <div class="field-label">Transition in</div>
        <select class="select-input" data-effect="transition" ${clip ? "" : "disabled"}>${transitions}</select>

        <div class="panel-divider"></div>
        <div class="field-label">Text overlay</div>
        <div class="inline-input">
          <input type="text" data-draft="draftOverlay" value="${esc(state.ui.draftOverlay)}" placeholder="Add a title at the playhead…" maxlength="80">
          <button type="button" class="btn btn-primary btn-sm" data-action="add-text">${icon("plus")} Add</button>
        </div>

        <div class="field-label">Audio & voiceover</div>
        <div class="inline-input">
          <input type="text" data-draft="draftVoiceover" value="${esc(state.ui.draftVoiceover || "")}" placeholder="Line the voice should read…" maxlength="200">
          <button type="button" class="btn btn-primary btn-sm" data-action="add-voiceover">${icon("mic")} Add</button>
        </div>
        <div class="audio-list">${audioRows}</div>
        <p class="integration-note">${icon("info")} Voiceovers are synthesized with EdgeTTS and mixed into the export.</p>`;
    },

    /* ---------------------------------------------------------------- events */
    handleClick(event) {
      const tabBtn = event.target.closest("[data-tab]");
      if (tabBtn) {
        VS.store.actions.setTab(tabBtn.dataset.tab);
        return;
      }

      const presetBtn = event.target.closest("[data-preset]");
      if (presetBtn) {
        VS.store.actions.setAI("aiPreset", presetBtn.dataset.preset);
        this.render();
        return;
      }

      const durationBtn = event.target.closest("[data-ai-duration]");
      if (durationBtn) {
        VS.store.actions.setAI("aiDuration", Number(durationBtn.dataset.aiDuration));
        this.render();
        return;
      }

      const aspectBtn = event.target.closest("[data-ai-aspect]");
      if (aspectBtn) {
        VS.store.actions.setAI("aiAspect", aspectBtn.dataset.aiAspect);
        this.render();
        return;
      }

      const styleBtn = event.target.closest("[data-caption-style]");
      if (styleBtn) {
        VS.store.actions.setCaptionStyle(styleBtn.dataset.captionStyle);
        return;
      }

      const mediaCard = event.target.closest("[data-media-id]");
      if (mediaCard) {
        const addBtn = event.target.closest("[data-add-media]");
        if (addBtn) {
          event.stopPropagation();
          this.addMediaToTimeline(addBtn.dataset.addMedia);
          return;
        }
        if (!event.target.closest("button")) {
          VS.store.actions.setSelectedMedia(mediaCard.dataset.mediaId);
        }
        return;
      }

      const addMediaBtn = event.target.closest("[data-add-media]");
      if (addMediaBtn) {
        this.addMediaToTimeline(addMediaBtn.dataset.addMedia);
        return;
      }

      const highlightBtn = event.target.closest("[data-add-highlight]");
      if (highlightBtn) {
        const hl = VS.store.state.ui.highlights.find((item) => item.id === highlightBtn.dataset.addHighlight);
        const mediaId = VS.store.state.ui.selectedMediaId;
        if (hl) {
          VS.store.actions.addClipFromMedia(mediaId, { trimStart: hl.start, duration: hl.end - hl.start });
          VS.toast("Highlight added to the timeline", "success");
        }
        return;
      }

      const captionSeek = event.target.closest("[data-caption-seek]");
      if (captionSeek) {
        const cap = VS.store.state.captions.find((item) => item.id === captionSeek.dataset.captionSeek);
        if (cap) {
          VS.store.actions.select("caption", cap.id);
          VS.store.actions.seek(cap.start);
        }
        return;
      }

      const captionRow = event.target.closest("[data-caption-row]");
      if (captionRow && !event.target.closest("input, button")) {
        VS.store.actions.select("caption", captionRow.dataset.captionRow);
        return;
      }

      const deleteCaption = event.target.closest("[data-delete-caption]");
      if (deleteCaption) {
        VS.store.actions.deleteCaption(deleteCaption.dataset.deleteCaption);
        return;
      }

      const audioRow = event.target.closest("[data-audio-id]");
      if (audioRow) {
        const deleteAudio = event.target.closest("[data-delete-audio]");
        if (deleteAudio) {
          event.stopPropagation();
          VS.store.actions.deleteAudio(deleteAudio.dataset.deleteAudio);
          return;
        }
        if (!event.target.closest("button")) {
          VS.store.actions.select("audio", audioRow.dataset.audioId);
        }
        return;
      }

      const filterBtn = event.target.closest("[data-filter]");
      if (filterBtn) {
        const clip = this.selectedClip();
        if (!clip) {
          VS.toast("Select a video clip first", "warn");
          return;
        }
        VS.store.actions.updateClip(clip.id, { filter: filterBtn.dataset.filter }, { event: "structure" });
        return;
      }

      const actionBtn = event.target.closest("[data-action]");
      if (!actionBtn) return;

      switch (actionBtn.dataset.action) {
        case "surprise":
          this.surprisePrompt();
          break;
        case "generate-ai":
          this.generateAI();
          break;
        case "add-trimmed":
          this.addTrimmed();
          break;
        case "detect-highlights":
          this.detectHighlights();
          break;
        case "add-caption":
          VS.store.actions.addCaption();
          VS.toast("Caption line added at the playhead");
          break;
        case "generate-captions":
          this.generateCaptions();
          break;
        case "add-text":
          if (VS.store.actions.addTextOverlay()) VS.toast("Text overlay added", "success");
          else VS.toast("Type a title first", "warn");
          break;
        case "add-voiceover":
          this.addVoiceover();
          break;
        case "credits-info":
          VS.toast("1 credit ≈ 5 seconds of generated video. Credits are local to this browser.", "info");
          break;
        default:
          break;
      }
    },

    handleInput(event) {
      const draftKey = event.target.dataset.draft;
      if (draftKey) {
        VS.store.actions.setDraft(draftKey, event.target.value);
        if (draftKey === "draftPrompt") {
          const counter = this.el.querySelector("#prompt-count");
          if (counter) counter.textContent = `${event.target.value.length}/400`;
        }
        return;
      }

      const trim = event.target.dataset.trim;
      if (trim) {
        const media = VS.store.state.media.find((item) => item.id === ui().selectedMediaId);
        if (!media) return;
        let start = ui().trimStart;
        let end = ui().trimEnd;
        if (trim === "start") start = clamp(Number(event.target.value), 0, end - 0.5);
        else end = clamp(Number(event.target.value), start + 0.5, media.duration);
        VS.store.actions.setTrim(start, end);
        const startOut = this.el.querySelector("#trim-start-out");
        const endOut = this.el.querySelector("#trim-end-out");
        if (startOut) startOut.textContent = `${ui().trimStart.toFixed(1)}s`;
        if (endOut) endOut.textContent = `${ui().trimEnd.toFixed(1)}s`;
        const range = this.el.querySelector(".trim-range");
        if (range) {
          range.style.left = `${(ui().trimStart / media.duration) * 100}%`;
          range.style.width = `${((ui().trimEnd - ui().trimStart) / media.duration) * 100}%`;
        }
        return;
      }

      const captionId = event.target.dataset.captionText;
      if (captionId) {
        VS.store.actions.updateCaption(captionId, { text: event.target.value });
        return;
      }

      if (event.target.dataset.effect === "speed") {
        const clip = this.selectedClip();
        if (!clip) return;
        VS.store.actions.updateClip(clip.id, { speed: Number(event.target.value) });
        const out = this.el.querySelector("#speed-out");
        if (out) out.textContent = `${Number(event.target.value).toFixed(1)}x`;
      }
    },

    handleChange(event) {
      const action = event.target.dataset.action;
      if (action === "toggle-captions") {
        VS.store.actions.toggleCaptions();
        return;
      }

      const captionId = event.target.dataset.captionText;
      if (captionId) {
        VS.store.notify("timeline");
        return;
      }

      if (event.target.dataset.effect === "speed") {
        VS.store.notify("timeline");
        return;
      }

      if (event.target.dataset.effect === "transition") {
        const clip = this.selectedClip();
        if (clip) VS.store.actions.updateClip(clip.id, { transition: event.target.value }, { event: "structure" });
        return;
      }

      if (event.target.id === "file-upload" && event.target.files && event.target.files[0]) {
        this.handleUpload(event.target.files[0]);
        event.target.value = "";
      }
    },

    handleKeydown(event) {
      if (event.key !== "Enter" && event.key !== " ") return;
      const card = event.target.closest("[data-media-id], [data-audio-id]");
      if (!card || event.target.closest("input, button")) return;
      event.preventDefault();
      if (card.dataset.mediaId) VS.store.actions.setSelectedMedia(card.dataset.mediaId);
      if (card.dataset.audioId) VS.store.actions.select("audio", card.dataset.audioId);
    },

    handleDrag(event, active) {
      const dropzone = event.target.closest("#dropzone");
      if (!dropzone) return;
      event.preventDefault();
      dropzone.classList.toggle("is-dragover", active);
    },

    handleDrop(event) {
      const dropzone = event.target.closest("#dropzone");
      if (!dropzone) return;
      event.preventDefault();
      dropzone.classList.remove("is-dragover");
      const file = event.dataTransfer && event.dataTransfer.files && event.dataTransfer.files[0];
      if (file) this.handleUpload(file);
    },

    /* ------------------------------------------------------------- utilities */
    selectedClip() {
      const selected = VS.store.selectedItem();
      return selected && selected.type === "clip" ? selected.item : null;
    },

    addMediaToTimeline(mediaId) {
      const media = VS.store.state.media.find((item) => item.id === mediaId);
      if (!media) return;
      VS.store.actions.addClipFromMedia(mediaId, {
        trimStart: 0,
        duration: Math.min(media.duration, 6)
      });
      VS.toast(`${media.name} added to timeline`, "success");
    },

    addTrimmed() {
      const state = VS.store.state;
      const media = state.media.find((item) => item.id === state.ui.selectedMediaId);
      if (!media) return;
      const duration = state.ui.trimEnd - state.ui.trimStart;
      VS.store.actions.addClipFromMedia(media.id, { trimStart: state.ui.trimStart, duration });
      VS.toast(`Trimmed ${duration.toFixed(1)}s clip added`, "success");
    },

    detectHighlights() {
      if (this.detecting) return;
      const state = VS.store.state;
      const media = state.media.find((item) => item.id === state.ui.selectedMediaId);
      if (!media) return;
      this.detecting = true;
      const button = this.el.querySelector('[data-action="detect-highlights"]');
      if (button) {
        button.disabled = true;
        button.innerHTML = `<span class="spinner"></span> Scanning scenes…`;
      }
      window.setTimeout(() => {
        this.detecting = false;
        VS.store.actions.setHighlights(VS.makeHighlightRanges(media.duration));
        VS.toast("3 highlight ranges marked (heuristic, no new media is rendered)", "success");
      }, 950);
    },

    surprisePrompt() {
      const prompt = VS.SAMPLE_PROMPTS[Math.floor(Math.random() * VS.SAMPLE_PROMPTS.length)];
      VS.store.actions.setDraft("draftPrompt", prompt);
      const textarea = this.el.querySelector("#ai-prompt");
      const counter = this.el.querySelector("#prompt-count");
      if (textarea) textarea.value = prompt;
      if (counter) counter.textContent = `${prompt.length}/400`;
    },

    async generateAI() {
      const state = VS.store.state;
      if (state.ui.generatingAI) return;
      const prompt = (state.ui.draftPrompt || "").trim();
      if (!prompt) {
        VS.toast("Describe the clip you want to generate", "warn");
        const field = this.el.querySelector("#ai-prompt");
        if (field) field.focus();
        return;
      }

      const preset = VS.AI_PRESETS.find((item) => item.id === state.ui.aiPreset) || VS.AI_PRESETS[0];
      const duration = state.ui.aiDuration;
      const aspect = state.ui.aiAspect || state.project.aspect;
      const cost = Math.max(1, Math.ceil(duration / 5));
      if (state.ui.credits < cost) {
        VS.toast("Not enough AI credits for this clip", "warn");
        return;
      }

      state.ui.generatingAI = true;
      state.ui.aiProgress = 0;
      state.ui.aiStage = "Reading your prompt…";
      this.render();

      const stages = [
        [16, "Locking the visual style…"],
        [34, "Building the scene…"],
        [58, "Animating camera movement…"],
        [78, "Rendering frames…"],
        [94, "Upscaling and polishing…"]
      ];

      try {
        /* Real AI generation: the adapter drives the text-to-video model
           (Gemini + Hugging Face). Errors are surfaced, never faked. */
        const result = await VS.api.post("/api/generate", {
          prompt,
          preset: preset.id,
          aspect,
          duration
        }, 30 * 60 * 1000);

        const media = result.media;
        state.ui.aiProgress = 100;
        state.ui.aiStage = "Complete";
        state.ui.generatingAI = false;
        const clipStart = VS.store.endOfVideo();
        VS.store.actions.addGeneratedMedia(media);
        // Expose the generated narration as a voice track so auto-captions work.
        if (media.audio_url) {
          VS.store.actions.addVoiceover({
            name: `AI Narrator — ${media.name}`,
            start: clipStart,
            duration: media.duration,
            src: media.audio_url
          });
        }
        (result.warnings || media.warnings || []).forEach((warning) => {
          VS.toast(warning, "warn");
        });
        VS.toast(`AI clip generated · ${duration}s`, "success");
      } catch (error) {
        state.ui.generatingAI = false;
        this.render();
        VS.toast(`Generation failed — ${error.message || "try again"}`, "error");
      }
    },

    /** Synthesize a real voiceover line and add it to the timeline. */
    async addVoiceover() {
      const state = VS.store.state;
      if (this.synthesizingVoice) return;
      const text = (state.ui.draftVoiceover || "").trim();
      if (!text) {
        VS.toast("Type the line the voice should read", "warn");
        return;
      }

      this.synthesizingVoice = true;
      this.render();
      try {
        // Real speech audio (EdgeTTS) from the studio adapter.
        const result = await VS.api.post("/api/tts", { text }, 5 * 60 * 1000);
        VS.store.actions.addVoiceover({
          name: "Voiceover",
          start: state.project.playhead,
          duration: result.duration || 6,
          src: result.audio_url
        });
        VS.toast("Voiceover added — real narration audio", "success");
      } catch (error) {
        VS.toast(`Voiceover failed — ${error.message || "try again"}`, "error");
      } finally {
        this.synthesizingVoice = false;
        this.render();
      }
    },

    async generateCaptions() {
      const state = VS.store.state;
      if (state.ui.generatingCaptions) return;
      state.ui.generatingCaptions = true;
      this.render();

      // Find the voiceover audio track (prefer one with a real audio source)
      const voiceTracks = state.audio.filter(a => a.type === "voice");
      const voiceTrack = voiceTracks.find(a => a.src) || voiceTracks[0];
      if (!voiceTrack) {
        VS.toast("No voiceover track found", "warn");
        state.ui.generatingCaptions = false;
        this.render();
        return;
      }

      try {
        // Real speech-to-text (faster-whisper) through the studio adapter.
        const result = await VS.api.post("/api/transcribe", {
          audio_url: voiceTrack.src,
          duration: voiceTrack.duration
        }, 10 * 60 * 1000);

        const captions = (result.captions || []).map((cap) => ({
          id: VS.util.uid("cap"),
          text: cap.text,
          start: cap.start,
          end: cap.end,
          size: cap.size || 64,
          color: cap.color || "#ffffff",
          y: cap.y || 82,
          style: cap.style || state.project.captionStyle
        }));

        if (!captions.length) throw new Error("No speech was detected in the track");

        state.ui.generatingCaptions = false;
        VS.store.actions.replaceCaptions(captions);
        VS.toast(`Captions generated — ${captions.length} lines`, "success");
      } catch (error) {
        state.ui.generatingCaptions = false;
        this.render();
        VS.toast(`Caption generation failed — ${error.message || "try again"}`, "error");
      }
    },

    async handleUpload(file) {
      if (!file || !file.type.startsWith("video/")) {
        VS.toast("Choose a video file (MP4, MOV or WebM)", "warn");
        return;
      }
      const url = URL.createObjectURL(file);
      const name = file.name.replace(/\.[^.]+$/, "") || "Uploaded clip";
      VS.toast("Reading video metadata…", "info");

      const duration = await new Promise((resolve) => {
        const video = document.createElement("video");
        let settled = false;
        const finish = (value) => {
          if (settled) return;
          settled = true;
          resolve(value);
        };
        video.preload = "metadata";
        video.onloadedmetadata = () => finish(Number.isFinite(video.duration) ? Math.max(1, video.duration) : 10);
        video.onerror = () => finish(10);
        video.src = url;
        window.setTimeout(() => finish(10), 2500);
      });

      VS.store.actions.addMediaItem({
        id: uid("media"),
        name,
        scene: "upload",
        duration: Math.round(duration * 10) / 10,
        type: "upload",
        src: url
      });
      VS.toast(`“${name}” added to your media bin`, "success");
    }
  };

  VS.components = VS.components || {};
  VS.components.sidebar = Sidebar;
})(window.VS);
