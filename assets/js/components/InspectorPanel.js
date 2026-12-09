/* ==========================================================================
   InspectorPanel — context-sensitive properties for clips, captions & audio
   ========================================================================== */

(function () {
  "use strict";

  const C = window.Cutline;

  const ANIMATIONS = [
    { id: "none", name: "None" },
    { id: "fade", name: "Fade in" },
    { id: "slide", name: "Slide up" },
    { id: "zoom", name: "Slow zoom" },
    { id: "glitch", name: "Glitch in" }
  ];

  const CAPTION_ANIMATIONS = [
    { id: "none", name: "None" },
    { id: "pop", name: "Pop" },
    { id: "slide", name: "Slide up" },
    { id: "fade", name: "Fade" }
  ];

  const FONTS = [
    { value: "", name: "Style default" },
    { value: "Inter, 'Segoe UI', sans-serif", name: "Inter" },
    { value: "'Arial Black', Impact, sans-serif", name: "Arial Black" },
    { value: "Georgia, serif", name: "Georgia" },
    { value: "'Courier New', monospace", name: "Courier" },
    { value: "Impact, Haettenschweiler, sans-serif", name: "Impact" },
    { value: "'Trebuchet MS', sans-serif", name: "Trebuchet" }
  ];

  class InspectorPanel {
    constructor(store) {
      this.store = store;
      this.el = document.getElementById("inspector");
      this.el.innerHTML = `
        <div class="inspector-top">
          <div class="inspector-heading">
            <span class="panel-kicker">INSPECTOR</span>
            <h2 id="inspector-title">Clip properties</h2>
          </div>
          <button class="icon-btn inspector-close" id="inspector-close" type="button" title="Close inspector" aria-label="Close inspector">
            ${C.icon("x")}
          </button>
        </div>
        <div class="inspector-scroll" id="inspector-body"></div>
      `;
      this.body = this.el.querySelector("#inspector-body");
      this.title = this.el.querySelector("#inspector-title");
      this.el.querySelector("#inspector-close").addEventListener("click", () => this.store.setInspector(false));
      this._bind();
      this.render();
      store.subscribe((state, kind, detail) => this.onState(state, kind, detail));
    }

    _bind() {
      this.body.addEventListener("input", (event) => this._handleInput(event));
      this.body.addEventListener("change", (event) => this._handleInput(event));
      this.body.addEventListener("click", (event) => {
        const swatch = event.target.closest("[data-swatch]");
        if (swatch) {
          const captionId = swatch.dataset.captionId;
          this.store.updateCaption(captionId, { color: swatch.dataset.swatch }, { source: "inspector" });
          const colorInput = this.body.querySelector("[data-caption-color]");
          if (colorInput) colorInput.value = swatch.dataset.swatch;
          this.body.querySelectorAll("[data-swatch]").forEach((item) => item.classList.toggle("is-active", item === swatch));
          return;
        }
        const action = event.target.closest("[data-inspector-action]")?.dataset.inspectorAction;
        if (!action) return;
        const selected = this.store.selected;
        if (action === "reset-transform" && selected?.type === "clip") {
          this.store.updateClip(selected.item.id, {
            transform: { x: 0, y: 0, scale: 1, rotation: 0, opacity: 1 }
          }, { source: "inspector" });
          this.render();
          C.toast("Transform reset");
        }
        if (action === "duplicate") this.store.duplicateSelection();
        if (action === "delete") this.store.deleteSelection();
        if (action === "mute-audio" && selected?.type === "audio") {
          const next = selected.item.volume > 0 ? 0 : 0.6;
          this.store.updateAudio(selected.item.id, { volume: next }, { source: "inspector" });
          this.render();
        }
      });
    }

    onState(state, kind) {
      if (kind === "time" || kind === "play" || kind === "export") return;
      if (kind === "selection") {
        this.render();
        return;
      }
      if (kind === "ui") {
        this.el.classList.toggle("is-open", state.ui.inspectorOpen);
        return;
      }
      if (kind === "project") {
        this.el.classList.toggle("is-open", state.ui.inspectorOpen);
        if (this.body.contains(document.activeElement)) return;
        this.render();
      }
    }

    render() {
      const selected = this.store.selected;
      const state = this.store.state;
      this.el.classList.toggle("is-open", state.ui.inspectorOpen);

      if (!selected) {
        this.title.textContent = "Project";
        this.body.innerHTML = this._projectMarkup();
        return;
      }

      if (selected.type === "clip") {
        this.title.textContent = "Clip properties";
        this.body.innerHTML = this._clipMarkup(selected.item);
      } else if (selected.type === "caption") {
        this.title.textContent = selected.item.kind === "title" ? "Text overlay" : "Caption properties";
        this.body.innerHTML = this._captionMarkup(selected.item);
      } else {
        this.title.textContent = "Audio properties";
        this.body.innerHTML = this._audioMarkup(selected.item);
      }
    }

    _projectMarkup() {
      const project = this.store.state.project;
      return `
        <div class="empty-inspector">
          <span class="empty-inspector-icon">${C.icon("sliders")}</span>
          <h3>Nothing selected</h3>
          <p>Click a clip, caption or audio track in the timeline to edit its properties.</p>
        </div>
        <div class="inspector-section">
          <div class="inspector-section-title">Project overview</div>
          <div class="project-stat-grid">
            <div><span>Format</span><strong>${project.aspect}</strong></div>
            <div><span>Duration</span><strong>${C.formatTimecode(this.store.duration)}</strong></div>
            <div><span>Clips</span><strong>${project.clips.length}</strong></div>
            <div><span>Captions</span><strong>${project.captions.length}</strong></div>
            <div><span>Audio</span><strong>${project.audio.length}</strong></div>
            <div><span>Resolution</span><strong>${project.resolution}</strong></div>
          </div>
        </div>
        <div class="inspector-section">
          <div class="inspector-section-title">Caption system</div>
          <div class="info-row"><span>Style</span><strong>${C.CAPTION_STYLES.find((style) => style.id === project.captionStyle)?.name || project.captionStyle}</strong></div>
          <div class="info-row"><span>Visible</span><strong>${project.captionsEnabled ? "Yes" : "Hidden"}</strong></div>
          <div class="info-row"><span>Frame rate</span><strong>${project.fps} fps</strong></div>
        </div>
        <div class="inspector-tip">
          ${C.icon("keyboard")}
          <p><strong>Shortcuts</strong> Space to play · S to split · Del to delete · ⌘Z to undo</p>
        </div>
      `;
    }

    _clipMarkup(clip) {
      const transform = clip.transform || { x: 0, y: 0, scale: 1, rotation: 0, opacity: 1 };
      return `
        <div class="selection-hero">
          <div class="selection-art scene-${clip.scene}" style="${C.sceneStyle(clip.scene, clip.palette)}">
            <span class="selection-art-shine"></span>
            <span class="selection-type">${clip.generated ? "AI CLIP" : "STOCK"}</span>
          </div>
          <div class="selection-copy">
            <strong>${C.escapeHtml(clip.name)}</strong>
            <small>${clip.duration.toFixed(2)}s · ${C.formatTimecode(clip.start)}</small>
            <span class="selection-chip">${clip.filter === "none" ? "Original" : clip.filter}</span>
          </div>
        </div>

        <div class="inspector-section">
          <div class="inspector-section-title">
            <span>Transform</span>
            <button class="text-btn subtle" data-inspector-action="reset-transform" type="button">${C.icon("refresh")} Reset</button>
          </div>
          <div class="property-grid">
            ${this._property("Position X", "transform.x", transform.x, -100, 100, 1, "%")}
            ${this._property("Position Y", "transform.y", transform.y, -100, 100, 1, "%")}
            ${this._property("Scale", "transform.scale", Math.round(transform.scale * 100), 10, 250, 1, "%")}
            ${this._property("Rotation", "transform.rotation", transform.rotation, -180, 180, 1, "°")}
          </div>
          ${this._property("Opacity", "transform.opacity", Math.round((transform.opacity ?? 1) * 100), 0, 100, 1, "%", true)}
        </div>

        <div class="inspector-section">
          <div class="inspector-section-title">Look & motion</div>
          <label class="select-field">
            <span>Filter / grade</span>
            <select data-clip-field="filter">
              ${C.FILTERS.map((filter) => `<option value="${filter.id}" ${clip.filter === filter.id ? "selected" : ""}>${filter.name}</option>`).join("")}
            </select>
          </label>
          <label class="select-field">
            <span>Clip animation</span>
            <select data-clip-field="animation">
              ${ANIMATIONS.map((animation) => `<option value="${animation.id}" ${clip.animation === animation.id ? "selected" : ""}>${animation.name}</option>`).join("")}
            </select>
          </label>
          <label class="select-field">
            <span>Transition in</span>
            <select data-clip-field="transition">
              ${C.TRANSITIONS.map((transition) => `<option value="${transition.id}" ${clip.transition === transition.id ? "selected" : ""}>${transition.name}</option>`).join("")}
            </select>
          </label>
        </div>

        <div class="inspector-section">
          <div class="inspector-section-title">Audio & timing</div>
          ${this._property("Volume", "volume", Math.round((clip.volume ?? 1) * 100), 0, 100, 1, "%")}
          ${this._property("Speed", "speed", clip.speed || 1, 0.5, 2, 0.05, "×")}
          <div class="info-row"><span>Timeline in</span><strong>${C.formatTimecode(clip.start)}</strong></div>
          <div class="info-row"><span>Source range</span><strong>${clip.trimStart.toFixed(1)}s – ${clip.trimEnd.toFixed(1)}s</strong></div>
        </div>

        <div class="inspector-actions">
          <button class="secondary-btn" data-inspector-action="duplicate" type="button">${C.icon("copy")} Duplicate</button>
          <button class="danger-btn" data-inspector-action="delete" type="button">${C.icon("trash")} Delete</button>
        </div>
      `;
    }

    _captionMarkup(caption) {
      const isTitle = caption.kind === "title";
      return `
        <div class="selection-hero caption-hero">
          <div class="caption-hero-preview cap-${this.store.state.project.captionStyle}">
            <span>${C.escapeHtml(caption.text)}</span>
          </div>
          <div class="selection-copy">
            <strong>${isTitle ? "Text overlay" : "Caption"}</strong>
            <small>${C.formatTimecode(caption.start)} → ${C.formatTimecode(caption.end)}</small>
            <span class="selection-chip">${isTitle ? "Text" : "Captions"}</span>
          </div>
        </div>

        <div class="inspector-section">
          <div class="inspector-section-title">Content</div>
          <label class="textarea-field">
            <span>Text</span>
            <textarea rows="3" data-caption-field="text" spellcheck="false">${C.escapeHtml(caption.text)}</textarea>
          </label>
          <div class="property-grid tight">
            <label class="number-field"><span>Start</span><input type="number" data-caption-field="start" min="0" step="0.1" value="${caption.start.toFixed(1)}"></label>
            <label class="number-field"><span>End</span><input type="number" data-caption-field="end" min="0" step="0.1" value="${caption.end.toFixed(1)}"></label>
          </div>
        </div>

        <div class="inspector-section">
          <div class="inspector-section-title">Typography</div>
          <label class="select-field">
            <span>Font family</span>
            <select data-caption-field="font">
              ${FONTS.map((font) => `<option value="${font.value}" ${(caption.font || "") === font.value ? "selected" : ""}>${font.name}</option>`).join("")}
            </select>
          </label>
          <label class="color-field">
            <span>Text color</span>
            <span class="color-input-wrap">
              <input type="color" data-caption-color data-caption-field="color" value="${caption.color || "#ffffff"}">
              <em>${(caption.color || "#ffffff").toUpperCase()}</em>
            </span>
          </label>
          <div class="swatch-row">
            ${["#ffffff", "#facc15", "#22d3ee", "#f472b6", "#a3e635", "#fb7185"].map((color) => `
              <button class="color-swatch ${caption.color === color ? "is-active" : ""}" data-swatch="${color}" data-caption-id="${caption.id}" type="button" style="--swatch:${color}" title="${color}" aria-label="Use ${color}"></button>
            `).join("")}
          </div>
          ${this._property("Size", "scale", Math.round((caption.scale || 1) * 100), 60, 180, 1, "%", false, "caption")}
          ${this._property("Opacity", "opacity", Math.round((caption.opacity ?? 1) * 100), 0, 100, 1, "%", false, "caption")}
        </div>

        <div class="inspector-section">
          <div class="inspector-section-title">Placement & motion</div>
          <label class="select-field">
            <span>Position</span>
            <select data-caption-field="position">
              <option value="top" ${caption.position === "top" ? "selected" : ""}>Top</option>
              <option value="middle" ${caption.position === "middle" ? "selected" : ""}>Middle</option>
              <option value="bottom" ${caption.position === "bottom" || !caption.position ? "selected" : ""}>Bottom</option>
            </select>
          </label>
          <label class="select-field">
            <span>Animation</span>
            <select data-caption-field="animation">
              ${CAPTION_ANIMATIONS.map((animation) => `<option value="${animation.id}" ${caption.animation === animation.id ? "selected" : ""}>${animation.name}</option>`).join("")}
            </select>
          </label>
          ${this._property("Rotation", "rotation", caption.rotation || 0, -20, 20, 1, "°", false, "caption")}
        </div>

        <div class="inspector-actions">
          <button class="secondary-btn" data-inspector-action="duplicate" type="button">${C.icon("copy")} Duplicate</button>
          <button class="danger-btn" data-inspector-action="delete" type="button">${C.icon("trash")} Delete</button>
        </div>
      `;
    }

    _audioMarkup(track) {
      const bars = Array.from({ length: 64 }, (_, index) => {
        const height = 18 + ((index * 17 + (track.seed || 7) * 13) % 72);
        return `<i style="height:${height}%"></i>`;
      }).join("");
      return `
        <div class="selection-hero audio-hero">
          <div class="audio-hero-art" style="--audio-color:${track.color || "#22d3ee"}">
            <span class="audio-wave">${bars}</span>
            <span class="selection-type">${C.escapeHtml(track.mood || "AUDIO")}</span>
          </div>
          <div class="selection-copy">
            <strong>${C.escapeHtml(track.name)}</strong>
            <small>${track.duration.toFixed(1)}s · ${track.bpm || 84} BPM</small>
            <span class="selection-chip">Music</span>
          </div>
        </div>

        <div class="inspector-section">
          <div class="inspector-section-title">Mix</div>
          ${this._property("Volume", "volume", Math.round((track.volume ?? 0.6) * 100), 0, 100, 1, "%", false, "audio")}
          <div class="info-row"><span>Starts at</span><strong>${C.formatTimecode(track.start)}</strong></div>
          <div class="info-row"><span>Duration</span><strong>${C.formatTimecode(track.duration)}</strong></div>
          <div class="info-row"><span>Ducking</span><strong class="accent-text">Auto under voice</strong></div>
        </div>

        <div class="inspector-actions">
          <button class="secondary-btn" data-inspector-action="mute-audio" type="button">${C.icon("volume-x")} ${track.volume > 0 ? "Mute" : "Unmute"}</button>
          <button class="danger-btn" data-inspector-action="delete" type="button">${C.icon("trash")} Delete</button>
        </div>
      `;
    }

    _property(label, field, value, min, max, step, unit, full = false, scope = "clip") {
      const display = unit === "×" ? `${Number(value).toFixed(2)}×` : `${value}${unit}`;
      const percent = ((Number(value) - min) / (max - min)) * 100;
      return `
        <label class="property ${full ? "is-full" : ""}">
          <span class="property-label"><span>${label}</span><b data-value-for="${field}">${display}</b></span>
          <input type="range"
            data-${scope}-field="${field}"
            data-unit="${unit}"
            data-min="${min}"
            data-max="${max}"
            min="${min}" max="${max}" step="${step}" value="${value}"
            style="--range-progress:${percent}%">
        </label>
      `;
    }

    _handleInput(event) {
      const element = event.target;
      if (event.type === "change" && element.type !== "range" && element.tagName !== "SELECT" && element.tagName !== "TEXTAREA" && element.type !== "color") return;
      const selected = this.store.selected;
      if (!selected) return;

      if (element.dataset.clipField) {
        if (selected.type !== "clip") return;
        const field = element.dataset.clipField;
        let value = element.value;
        if (element.type === "range") value = Number(value);
        if (field === "transform.scale") value = Number(value) / 100;
        if (field === "transform.opacity") value = Number(value) / 100;
        if (field === "volume") value = Number(value) / 100;
        if (field === "speed") value = Number(value);
        const patch = {};
        if (field.startsWith("transform.")) {
          patch.transform = { [field.split(".")[1]]: value };
        } else {
          patch[field] = value;
        }
        this.store.updateClip(selected.item.id, patch, { source: "inspector" });
        this._updateRangeLabel(element);
        return;
      }

      if (element.dataset.captionField) {
        if (selected.type !== "caption") return;
        const field = element.dataset.captionField;
        let value = element.value;
        if (field === "scale") value = Number(value) / 100;
        if (field === "opacity") value = Number(value) / 100;
        if (["start", "end", "rotation"].includes(field)) value = Number(value);
        this.store.updateCaption(selected.item.id, { [field]: value }, { source: "inspector" });
        this._updateRangeLabel(element);
        if (field === "color") {
          const em = this.body.querySelector(".color-input-wrap em");
          if (em) em.textContent = String(value).toUpperCase();
        }
        return;
      }

      if (element.dataset.audioField) {
        if (selected.type !== "audio") return;
        const value = Number(element.value) / 100;
        this.store.updateAudio(selected.item.id, { [element.dataset.audioField]: value }, { source: "inspector" });
        this._updateRangeLabel(element);
      }
    }

    _updateRangeLabel(input) {
      if (input.type !== "range") return;
      const field = input.dataset.clipField || input.dataset.captionField || input.dataset.audioField;
      const label = this.body.querySelector(`[data-value-for="${field}"]`);
      if (!label) return;
      const unit = input.dataset.unit || "";
      let value = Number(input.value);
      if (unit === "×") label.textContent = `${value.toFixed(2)}×`;
      else if (unit === "%") label.textContent = `${Math.round(value)}%`;
      else label.textContent = `${value}${unit}`;
      const min = Number(input.min);
      const max = Number(input.max);
      input.style.setProperty("--range-progress", `${((value - min) / (max - min)) * 100}%`);
    }
  }

  C.InspectorPanel = InspectorPanel;
})();
