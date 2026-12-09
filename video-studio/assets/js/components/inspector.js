/* ==========================================================================
   InspectorPanel — context-sensitive properties for the current selection
   ========================================================================== */
(function (VS) {
  "use strict";
  const { icon, esc, fmtTime, clamp } = VS.util;

  const NUMERIC = new Set([
    "x", "y", "scale", "rotation", "opacity", "volume", "speed",
    "start", "duration", "end", "size", "fade"
  ]);

  const TYPE_META = {
    clip: { label: "Video clip", icon: "film" },
    caption: { label: "Caption", icon: "captions" },
    text: { label: "Text overlay", icon: "text" },
    audio: { label: "Audio", icon: "music" }
  };

  const Inspector = {
    el: null,

    mount(el) {
      this.el = el;
      this.el.addEventListener("input", (event) => this.handleInput(event));
      this.el.addEventListener("change", (event) => this.handleChange(event));
      this.el.addEventListener("focusin", () => VS.store.actions.beginEdit());
      this.el.addEventListener("focusout", () => VS.store.actions.endEdit());
      this.el.addEventListener("click", (event) => this.handleClick(event));

      VS.store.on("structure", () => this.render());
      VS.store.on("preview", () => this.sync());
      VS.store.on("timeline", () => this.sync());
      this.render();
    },

    /* ------------------------------------------------------------ rendering */
    render() {
      if (!this.el) return;
      const selected = VS.store.selectedItem();

      if (!selected) {
        this.el.innerHTML = `
          <div class="inspector-head">
            <span class="inspector-kicker">Inspector</span>
          </div>
          <div class="inspector-empty">
            <span class="inspector-empty-icon">${icon("layers")}</span>
            <strong>Nothing selected</strong>
            <p>Pick a clip, caption or audio track on the timeline to edit its properties.</p>
          </div>`;
        return;
      }

      const meta = TYPE_META[selected.type] || TYPE_META.clip;
      this.el.innerHTML = `
        <div class="inspector-head">
          <div class="inspector-title">
            <span class="inspector-kicker">${icon(meta.icon)} ${meta.label}</span>
            <strong title="${esc(this.titleFor(selected))}">${esc(this.titleFor(selected))}</strong>
          </div>
          <button type="button" class="icon-btn icon-btn--xs" data-insp="deselect" aria-label="Clear selection" title="Clear selection">${icon("close")}</button>
        </div>
        <div class="inspector-body">${this.bodyFor(selected)}</div>`;
    },

    titleFor(selected) {
      const item = selected.item;
      if (selected.type === "clip") return item.name;
      if (selected.type === "caption") return item.text;
      if (selected.type === "text") return item.text;
      return item.name;
    },

    bodyFor(selected) {
      if (selected.type === "clip") return this.clipBody(selected.item);
      if (selected.type === "caption") return this.captionBody(selected.item);
      if (selected.type === "text") return this.textBody(selected.item);
      return this.audioBody(selected.item);
    },

    section(title, content, extra) {
      return `
        <section class="insp-section">
          <div class="insp-section-head"><h3>${title}</h3>${extra || ""}</div>
          ${content}
        </section>`;
    },

    slider(prop, label, options) {
      const opts = options || {};
      const value = opts.value;
      return `
        <label class="insp-field">
          <span class="insp-field-top"><span>${label}</span><output data-out="${prop}">${this.format(prop, value)}</output></span>
          <input type="range" data-prop="${prop}" min="${opts.min}" max="${opts.max}" step="${opts.step || 1}" value="${value}">
        </label>`;
    },

    pair(a, b) {
      return `<div class="insp-pair">${a}${b}</div>`;
    },

    numberField(prop, label, options) {
      const opts = options || {};
      return `
        <label class="insp-field insp-field--tight">
          <span class="insp-field-top"><span>${label}</span></span>
          <input class="num-input" type="number" data-prop="${prop}" min="${opts.min}" max="${opts.max}" step="${opts.step || 0.1}" value="${opts.value}">
        </label>`;
    },

    selectField(prop, label, entries, value) {
      return `
        <label class="insp-field insp-field--tight">
          <span class="insp-field-top"><span>${label}</span></span>
          <select class="select-input" data-prop="${prop}">
            ${entries.map(([id, name]) => `<option value="${id}"${id === value ? " selected" : ""}>${name}</option>`).join("")}
          </select>
        </label>`;
    },

    colorField(prop, label, value) {
      return `
        <label class="insp-field insp-field--tight">
          <span class="insp-field-top"><span>${label}</span></span>
          <span class="color-field">
            <input type="color" data-prop="${prop}" value="${value}">
            <span data-out="${prop}">${value.toUpperCase()}</span>
          </span>
        </label>`;
    },

    /* ------------------------------------------------------------ clip body */
    clipBody(clip) {
      const transform = this.section("Transform", `
        ${this.pair(
          this.numberField("x", "X position", { value: clip.x || 0, min: -100, max: 100 }),
          this.numberField("y", "Y position", { value: clip.y || 0, min: -100, max: 100 })
        )}
        ${this.pair(
          this.numberField("scale", "Scale", { value: clip.scale || 100, min: 10, max: 400, step: 1 }),
          this.numberField("rotation", "Rotation", { value: clip.rotation || 0, min: -180, max: 180, step: 1 })
        )}
        ${this.slider("opacity", "Opacity", { value: clip.opacity == null ? 100 : clip.opacity, min: 0, max: 100 })}
      `);

      const timing = this.section("Timing", `
        ${this.pair(
          this.numberField("start", "Start", { value: clip.start, min: 0, max: 600, step: 0.1 }),
          this.numberField("duration", "Duration", { value: clip.duration, min: 0.3, max: 600, step: 0.1 })
        )}
        ${this.slider("speed", "Speed", { value: clip.speed || 1, min: 0.5, max: 2, step: 0.1 })}
        <p class="insp-note">${icon("info")} ${fmtTime(clip.start)} → ${fmtTime(clip.start + clip.duration)} on the timeline</p>
      `, `<span class="pill pill--ghost">${VS.util.fmtShort(clip.duration)}</span>`);

      const look = this.section("Look & feel", `
        ${this.selectField("filter", "Filter", VS.FILTERS.map((f) => [f.id, f.name]), clip.filter || "none")}
        ${this.selectField("transition", "Transition in", VS.TRANSITIONS.map((t) => [t, t[0].toUpperCase() + t.slice(1)]), clip.transition || "fade")}
      `);

      const sound = this.section("Clip audio", `
        ${this.slider("volume", "Volume", { value: clip.volume == null ? 80 : clip.volume, min: 0, max: 100 })}
      `);

      return `${transform}${timing}${look}${sound}${this.actionsRow("clip")}`;
    },

    /* --------------------------------------------------------- caption body */
    captionBody(cap) {
      const content = this.section("Caption text", `
        <label class="insp-field">
          <textarea class="insp-textarea" data-prop="text" rows="3" maxlength="180">${esc(cap.text)}</textarea>
        </label>
      `, `<span class="pill pill--ghost">${VS.util.fmtShort(cap.end - cap.start)}</span>`);

      const type = this.section("Typography", `
        ${this.pair(
          this.numberField("size", "Font size", { value: cap.size || 64, min: 12, max: 120, step: 1 }),
          this.colorField("color", "Colour", cap.color || "#ffffff")
        )}
        ${this.slider("y", "Vertical position", { value: cap.y || 82, min: 10, max: 94 })}
        ${this.selectField("style", "Style preset", VS.CAPTION_STYLES.map((s) => [s.id, s.name]), cap.style || "karaoke")}
      `);

      const timing = this.section("Timing", `
        ${this.pair(
          this.numberField("start", "In", { value: cap.start, min: 0, max: 600, step: 0.1 }),
          this.numberField("end", "Out", { value: cap.end, min: 0.2, max: 600, step: 0.1 })
        )}
        <p class="insp-note">${icon("clock")} ${fmtTime(cap.start)} → ${fmtTime(cap.end)}</p>
      `);

      return `${content}${type}${timing}${this.actionsRow("caption")}`;
    },

    /* ------------------------------------------------------------ text body */
    textBody(text) {
      const content = this.section("Overlay text", `
        <label class="insp-field">
          <textarea class="insp-textarea" data-prop="text" rows="2" maxlength="120">${esc(text.text)}</textarea>
        </label>
      `);

      const layout = this.section("Layout", `
        ${this.pair(
          this.numberField("x", "X", { value: text.x, min: 0, max: 100, step: 1 }),
          this.numberField("y", "Y", { value: text.y, min: 0, max: 100, step: 1 })
        )}
        ${this.pair(
          this.numberField("size", "Size", { value: text.size, min: 12, max: 120, step: 1 }),
          this.colorField("color", "Colour", text.color || "#ffffff")
        )}
        ${this.selectField("animation", "Animation", [
          ["fade-up", "Fade up"],
          ["pop", "Pop in"],
          ["slide-left", "Slide in"],
          ["none", "None"]
        ], text.animation || "fade-up")}
      `);

      const timing = this.section("Timing", `
        ${this.pair(
          this.numberField("start", "Start", { value: text.start, min: 0, max: 600, step: 0.1 }),
          this.numberField("duration", "Duration", { value: text.duration, min: 0.3, max: 600, step: 0.1 })
        )}
      `);

      return `${content}${layout}${timing}${this.actionsRow("text")}`;
    },

    /* ----------------------------------------------------------- audio body */
    audioBody(track) {
      const details = this.section("Track", `
        <label class="insp-field">
          <span class="insp-field-top"><span>Name</span></span>
          <input class="text-input" type="text" data-prop="name" value="${esc(track.name)}" maxlength="60">
        </label>
        ${this.slider("volume", "Volume", { value: track.volume == null ? 100 : track.volume, min: 0, max: 100 })}
        ${this.slider("fade", "Fade in / out", { value: track.fade || 0, min: 0, max: 3, step: 0.1 })}
      `, `<span class="pill pill--ghost">${track.type === "voice" ? "Voice" : "Music"}</span>`);

      const timing = this.section("Timing", `
        ${this.pair(
          this.numberField("start", "Start", { value: track.start, min: 0, max: 600, step: 0.1 }),
          this.numberField("duration", "Duration", { value: track.duration, min: 0.3, max: 600, step: 0.1 })
        )}
        <p class="insp-note">${icon("clock")} ${fmtTime(track.start)} → ${fmtTime(track.start + track.duration)}</p>
      `);

      return `${details}${timing}${this.actionsRow("audio")}`;
    },

    actionsRow(type) {
      return `
        <div class="insp-actions">
          <button type="button" class="btn btn-ghost btn-sm" data-insp="duplicate">${icon("copy")} Duplicate</button>
          <button type="button" class="btn btn-ghost btn-sm danger" data-insp="delete">${icon("trash")} Delete</button>
        </div>
        <p class="insp-note insp-note--foot">${icon("info")} ${type === "clip" ? "Split with S at the playhead." : "Drag the block on the timeline to retime."}</p>`;
    },

    /* ------------------------------------------------------------- events */
    handleInput(event) {
      const input = event.target.closest("[data-prop]");
      if (!input) return;
      this.apply(input.dataset.prop, input.value);
    },

    handleChange(event) {
      const input = event.target.closest("[data-prop]");
      if (input) {
        this.apply(input.dataset.prop, input.value);
        VS.store.actions.endEdit();
      }
    },

    handleClick(event) {
      const button = event.target.closest("[data-insp]");
      if (!button) return;
      const action = button.dataset.insp;
      if (action === "deselect") {
        VS.store.actions.select(null, null);
      } else if (action === "duplicate") {
        if (VS.store.actions.duplicateSelected()) VS.toast("Duplicated selection", "success");
      } else if (action === "delete") {
        if (VS.store.actions.deleteSelected()) VS.toast("Deleted from timeline", "info");
      }
    },

    apply(prop, raw) {
      const selected = VS.store.selectedItem();
      if (!selected) return;
      const value = NUMERIC.has(prop) ? Number(raw) : raw;
      if (NUMERIC.has(prop) && Number.isNaN(value)) return;
      const patch = { [prop]: value };

      if (prop === "duration" && value < 0.3) patch.duration = 0.3;

      if (selected.type === "clip") {
        const clip = selected.item;
        if (prop === "duration") {
          const max = Math.max(0.3, (clip.sourceDuration || clip.duration) - (clip.trimStart || 0));
          patch.duration = clamp(value, 0.3, max);
        }
        if (prop === "start") patch.start = Math.max(0, value);
        if (prop === "speed") {
          const max = Math.max(0.3, (clip.sourceDuration || clip.duration) - (clip.trimStart || 0));
          patch.speed = clamp(value, 0.5, 2);
          patch.duration = Math.min(clip.duration, max);
        }
        VS.store.actions.updateClip(clip.id, patch);
      } else if (selected.type === "caption") {
        const cap = selected.item;
        if (prop === "start") patch.start = clamp(value, 0, cap.end - 0.3);
        if (prop === "end") patch.end = Math.max(cap.start + 0.3, value);
        VS.store.actions.updateCaption(cap.id, patch);
      } else if (selected.type === "text") {
        VS.store.actions.updateText(selected.item.id, patch);
      } else if (selected.type === "audio") {
        const track = selected.item;
        if (prop === "start") patch.start = Math.max(0, value);
        if (prop === "duration") patch.duration = Math.max(0.3, value);
        VS.store.actions.updateAudio(track.id, patch);
      }

      const out = this.el.querySelector(`[data-out="${prop}"]`);
      if (out) out.textContent = this.format(prop, patch[prop]);
      if (["start", "end", "duration", "text", "name", "filter", "transition", "animation", "style", "size", "color", "y"].includes(prop)) {
        VS.store.notify("timeline");
      }
    },

    sync() {
      if (!this.el) return;
      const selected = VS.store.selectedItem();
      if (!selected) return;
      const item = selected.item;
      this.el.querySelectorAll("[data-prop]").forEach((input) => {
        if (document.activeElement === input) return;
        const prop = input.dataset.prop;
        if (!(prop in item)) return;
        const value = item[prop];
        if (input.type === "range" || input.type === "number") {
          if (Number(input.value) !== Number(value)) input.value = value;
        } else if (input.value !== String(value)) {
          input.value = value;
        }
      });
      this.el.querySelectorAll("[data-out]").forEach((out) => {
        const prop = out.dataset.out;
        if (prop in item) out.textContent = this.format(prop, item[prop]);
      });
    },

    format(prop, value) {
      if (value == null || Number.isNaN(value)) return "—";
      switch (prop) {
        case "scale":
        case "opacity":
        case "volume":
        case "y":
        case "x":
          return `${Math.round(value)}%`;
        case "rotation":
          return `${Math.round(value)}°`;
        case "size":
          return `${Math.round(value)}px`;
        case "speed":
          return `${Number(value).toFixed(1)}x`;
        case "fade":
          return `${Number(value).toFixed(1)}s`;
        case "start":
        case "end":
        case "duration":
          return `${Number(value).toFixed(1)}s`;
        case "color":
          return String(value).toUpperCase();
        default:
          return String(value);
      }
    }
  };

  VS.components = VS.components || {};
  VS.components.inspector = Inspector;
})(window.VS);
