/* ==========================================================================
   Timeline — ruler, multi-track lanes, playhead, trim and drag interactions
   ========================================================================== */
(function (VS) {
  "use strict";
  const { icon, esc, fmtTime, fmtShort, clamp, round } = VS.util;

  const SNAP = 0.1;

  const Timeline = {
    el: null,
    scroll: null,
    content: null,
    drag: null,
    pointerBound: false,

    mount(el) {
      this.el = el;
      this.el.innerHTML = `
        <div class="tl-toolbar">
          <div class="tl-actions">
            <button type="button" class="tl-tool" data-tl="split" title="Split at playhead (S)">${icon("split")}<span>Split</span></button>
            <button type="button" class="tl-tool" data-tl="duplicate" title="Duplicate selection">${icon("copy")}<span>Duplicate</span></button>
            <button type="button" class="tl-tool tl-tool--danger" data-tl="delete" title="Delete selection">${icon("trash")}<span>Delete</span></button>
            <span class="tl-sep" aria-hidden="true"></span>
            <span class="tl-timecode" id="tl-timecode">00:00.00</span>
            <span class="tl-duration" id="tl-duration">/ 00:00.00</span>
          </div>
          <div class="tl-tip">${icon("info")} Drag blocks to retime · pull the edges to trim · double-click to jump</div>
          <div class="tl-zoom">
            <button type="button" class="icon-btn icon-btn--xs" data-tl="zoom-out" aria-label="Zoom timeline out">${icon("minus")}</button>
            <input type="range" id="tl-zoom" min="28" max="160" step="2" value="54" aria-label="Timeline zoom">
            <button type="button" class="icon-btn icon-btn--xs" data-tl="zoom-in" aria-label="Zoom timeline in">${icon("plus")}</button>
            <button type="button" class="icon-btn icon-btn--xs" data-tl="fit" aria-label="Fit timeline" title="Fit to window">${icon("fit")}</button>
          </div>
        </div>
        <div class="tl-body">
          <div class="tl-labels" aria-hidden="true">
            <div class="tl-label tl-label--ruler">Tracks</div>
            <div class="tl-label"><span class="tl-dot tl-dot--cap"></span>Captions</div>
            <div class="tl-label"><span class="tl-dot tl-dot--vid"></span>Video</div>
            <div class="tl-label"><span class="tl-dot tl-dot--aud"></span>Audio</div>
          </div>
          <div class="tl-scroll" id="tl-scroll">
            <div class="tl-content" id="tl-content">
              <div class="tl-ruler" id="tl-ruler"></div>
              <div class="tl-track tl-track--captions" data-track="captions"></div>
              <div class="tl-track tl-track--video" data-track="video"></div>
              <div class="tl-track tl-track--audio" data-track="audio"></div>
              <div class="tl-playhead" id="tl-playhead"><span class="tl-playhead-grip"></span></div>
            </div>
          </div>
        </div>`;

      this.scroll = this.el.querySelector("#tl-scroll");
      this.content = this.el.querySelector("#tl-content");

      this.el.addEventListener("click", (event) => this.handleClick(event));
      this.el.addEventListener("pointerdown", (event) => this.handlePointerDown(event));
      this.el.addEventListener("dblclick", (event) => this.handleDoubleClick(event));
      this.el.addEventListener("input", (event) => this.handleInput(event));

      VS.store.on("structure", () => this.render());
      VS.store.on("timeline", () => this.render());
      VS.store.on("time", () => this.updateTime());
      VS.store.on("transport", () => this.updateTransport());

      this.render();
      this.bindPointer();
    },

    /* ------------------------------------------------------------ rendering */
    render() {
      if (!this.el) return;
      const state = VS.store.state;
      const project = state.project;
      const pps = project.pps;
      const duration = VS.store.duration();
      const width = Math.max(640, Math.ceil(duration * pps) + 120);

      this.content.style.width = `${width}px`;

      const ruler = this.el.querySelector("#tl-ruler");
      ruler.innerHTML = this.renderRuler(duration, pps);

      this.el.querySelector('[data-track="captions"]').innerHTML = state.captions
        .map((cap) => this.block("caption", cap, cap.start, cap.end - cap.start, pps, `
          <span class="tl-block-title">${esc(cap.text)}</span>
        `))
        .join("");

      this.el.querySelector('[data-track="video"]').innerHTML = state.clips
        .map((clip) => this.block("clip", clip, clip.start, clip.duration, pps, `
          <span class="tl-block-thumb scene-thumb--${clip.scene}"></span>
          <span class="tl-block-copy">
            <strong>${esc(clip.name)}</strong>
            <span>${fmtShort(clip.duration)}${clip.filter && clip.filter !== "none" ? " · " + clip.filter : ""}</span>
          </span>
        `))
        .join("");

      this.el.querySelector('[data-track="audio"]').innerHTML = state.audio
        .map((track, index) => this.block("audio", track, track.start, track.duration, pps, `
          <span class="tl-block-icon">${icon(track.type === "voice" ? "mic" : "music")}</span>
          <span class="tl-block-copy">
            <strong>${esc(track.name)}</strong>
            <span>${Math.round(track.volume)}%</span>
          </span>
        `, index % 2))
        .join("");

      const zoom = this.el.querySelector("#tl-zoom");
      if (zoom && Number(zoom.value) !== pps) zoom.value = String(pps);

      const total = this.el.querySelector("#tl-duration");
      if (total) total.textContent = `/ ${fmtTime(duration)}`;

      this.updateTime();
    },

    renderRuler(duration, pps) {
      const steps = [0.5, 1, 2, 5, 10, 15, 30, 60, 120];
      const step = steps.find((value) => value * pps >= 54) || 120;
      const minor = step / 2;
      let html = "";
      const total = Math.max(duration, 10);

      for (let time = 0; time <= total + step; time += minor) {
        const left = time * pps;
        const major = Math.abs(time % step) < 0.001 || Math.abs((time % step) - step) < 0.001;
        html += `<span class="tl-tick${major ? " tl-tick--major" : ""}" style="left:${left}px">
          ${major ? `<em>${this.rulerLabel(time, step)}</em>` : ""}
        </span>`;
      }
      return html;
    },

    rulerLabel(time, step) {
      if (step < 1) return `${time.toFixed(1)}s`;
      const mins = Math.floor(time / 60);
      const secs = Math.floor(time % 60);
      if (step >= 60) return `${mins}:00`;
      return mins > 0 ? `${mins}:${String(secs).padStart(2, "0")}` : `${secs}s`;
    },

    block(type, item, start, duration, pps, inner, lane) {
      const selected = VS.store.state.project.selected;
      const isSelected = selected && selected.type === type && selected.id === item.id;
      const left = start * pps;
      const width = Math.max(16, duration * pps);
      return `
        <div class="tl-block tl-block--${type}${isSelected ? " is-selected" : ""}"
             data-block="${type}" data-id="${item.id}" data-lane="${lane || 0}"
             style="left:${left}px;width:${width}px"
             title="${esc(item.name || item.text || "")}">
          <span class="tl-handle tl-handle--l" data-handle="l" aria-hidden="true"></span>
          <div class="tl-block-inner">${inner}</div>
          <span class="tl-handle tl-handle--r" data-handle="r" aria-hidden="true"></span>
        </div>`;
    },

    /* -------------------------------------------------------------- playhead */
    updateTime() {
      if (!this.el) return;
      const state = VS.store.state;
      const pps = state.project.pps;
      const time = state.project.playhead;
      const playhead = this.el.querySelector("#tl-playhead");
      if (playhead) playhead.style.left = `${time * pps}px`;

      const code = this.el.querySelector("#tl-timecode");
      if (code) code.textContent = fmtTime(time);

      this.el.querySelectorAll(".tl-block").forEach((block) => {
        const type = block.dataset.block;
        const id = block.dataset.id;
        let active = false;
        if (type === "clip") {
          const clip = state.clips.find((item) => item.id === id);
          active = !!clip && time >= clip.start && time < clip.start + clip.duration;
        } else if (type === "caption") {
          const cap = state.captions.find((item) => item.id === id);
          active = !!cap && time >= cap.start && time <= cap.end;
        } else {
          const track = state.audio.find((item) => item.id === id);
          active = !!track && time >= track.start && time < track.start + track.duration;
        }
        block.classList.toggle("is-active", active);
      });

      if (state.project.playing && this.scroll) {
        const x = time * pps;
        const viewLeft = this.scroll.scrollLeft;
        const viewRight = viewLeft + this.scroll.clientWidth;
        if (x > viewRight - 80) this.scroll.scrollLeft = x - this.scroll.clientWidth * 0.35;
        else if (x < viewLeft) this.scroll.scrollLeft = Math.max(0, x - 40);
      }
    },

    updateTransport() {
      if (!this.el) return;
      this.el.classList.toggle("is-playing", VS.store.state.project.playing);
    },

    /* --------------------------------------------------------------- actions */
    handleClick(event) {
      const tool = event.target.closest("[data-tl]");
      if (!tool) return;
      const action = tool.dataset.tl;
      const state = VS.store.state;

      if (action === "split") {
        if (VS.store.actions.splitAtPlayhead()) VS.toast("Clip split at playhead", "success");
        else VS.toast("Move the playhead over a clip to split", "warn");
      }
      if (action === "duplicate") {
        if (VS.store.actions.duplicateSelected()) VS.toast("Duplicated selection", "success");
      }
      if (action === "delete") {
        if (VS.store.actions.deleteSelected()) VS.toast("Deleted from timeline", "info");
      }
      if (action === "zoom-in") VS.store.actions.setPps(state.project.pps + 10);
      if (action === "zoom-out") VS.store.actions.setPps(state.project.pps - 10);
      if (action === "fit") VS.store.actions.fitTimeline(this.scroll.clientWidth);
    },

    handleInput(event) {
      if (event.target.id === "tl-zoom") {
        VS.store.actions.setPps(Number(event.target.value));
      }
    },

    handleDoubleClick(event) {
      const block = event.target.closest(".tl-block");
      if (!block) return;
      const type = block.dataset.block;
      const id = block.dataset.id;
      const state = VS.store.state;
      const item =
        type === "clip" ? state.clips.find((entry) => entry.id === id) :
        type === "caption" ? state.captions.find((entry) => entry.id === id) :
        state.audio.find((entry) => entry.id === id);
      if (!item) return;
      VS.store.actions.select(type, id);
      VS.store.actions.seek(item.start);
    },

    /* ------------------------------------------------------------- dragging */
    bindPointer() {
      if (this.pointerBound) return;
      this.pointerBound = true;
      window.addEventListener("pointermove", (event) => this.handlePointerMove(event));
      window.addEventListener("pointerup", () => this.handlePointerUp());
      window.addEventListener("pointercancel", () => this.handlePointerUp());
    },

    timeFromEvent(event) {
      const rect = this.content.getBoundingClientRect();
      return Math.max(0, (event.clientX - rect.left) / VS.store.state.project.pps);
    },

    handlePointerDown(event) {
      if (event.button !== 0) return;
      if (event.target.closest(".tl-toolbar")) return;

      const block = event.target.closest(".tl-block");
      const lane = event.target.closest(".tl-ruler, .tl-track");

      if (block) {
        const type = block.dataset.block;
        const id = block.dataset.id;
        const state = VS.store.state;
        const item =
          type === "clip" ? state.clips.find((entry) => entry.id === id) :
          type === "caption" ? state.captions.find((entry) => entry.id === id) :
          state.audio.find((entry) => entry.id === id);
        if (!item) return;

        event.preventDefault();
        if (!(state.project.selected && state.project.selected.id === id)) {
          VS.store.actions.select(type, id);
        }

        const handle = event.target.closest("[data-handle]");
        const mode = handle ? (handle.dataset.handle === "l" ? "trim-l" : "trim-r") : "move";
        VS.store.actions.beginEdit();
        this.drag = {
          mode,
          type,
          id,
          startX: event.clientX,
          origin: {
            start: item.start,
            duration: item.duration != null ? item.duration : item.end - item.start,
            end: item.end,
            trimStart: item.trimStart || 0,
            sourceDuration: item.sourceDuration || null
          }
        };
        return;
      }

      if (lane) {
        event.preventDefault();
        const time = this.timeFromEvent(event);
        VS.store.actions.seek(round(time, 2));
        this.drag = { mode: "scrub" };
      }
    },

    handlePointerMove(event) {
      if (!this.drag) return;
      const state = VS.store.state;
      const pps = state.project.pps;

      if (this.drag.mode === "scrub") {
        VS.store.actions.seek(round(this.timeFromEvent(event), 2));
        return;
      }

      const delta = (event.clientX - this.drag.startX) / pps;
      const { mode, type, id, origin } = this.drag;

      if (type === "clip") {
        const clip = state.clips.find((item) => item.id === id);
        if (!clip) return;
        const maxDuration = Math.max(0.3, (origin.sourceDuration || origin.duration) - origin.trimStart);

        if (mode === "move") {
          const start = Math.max(0, round(origin.start + delta, 1));
          VS.store.actions.updateClip(id, { start }, { event: "timeline" });
        } else if (mode === "trim-l") {
          const start = clamp(round(origin.start + delta, 1), 0, origin.start + origin.duration - 0.3);
          const shift = start - origin.start;
          VS.store.actions.updateClip(id, {
            start,
            duration: round(origin.duration - shift, 1),
            trimStart: Math.max(0, round(origin.trimStart + shift, 1))
          }, { event: "timeline" });
        } else {
          const duration = clamp(round(origin.duration + delta, 1), 0.3, maxDuration);
          VS.store.actions.updateClip(id, { duration }, { event: "timeline" });
        }
        return;
      }

      if (type === "caption") {
        const cap = state.captions.find((item) => item.id === id);
        if (!cap) return;
        if (mode === "move") {
          const shift = Math.max(-origin.start, round(delta, 1));
          VS.store.actions.updateCaption(id, {
            start: round(origin.start + shift, 1),
            end: round(origin.end + shift, 1)
          }, { event: "timeline" });
        } else if (mode === "trim-l") {
          const start = clamp(round(origin.start + delta, 1), 0, origin.end - 0.4);
          VS.store.actions.updateCaption(id, { start }, { event: "timeline" });
        } else {
          const end = Math.max(origin.start + 0.4, round(origin.end + delta, 1));
          VS.store.actions.updateCaption(id, { end }, { event: "timeline" });
        }
        return;
      }

      if (type === "audio") {
        const track = state.audio.find((item) => item.id === id);
        if (!track) return;
        if (mode === "move") {
          VS.store.actions.updateAudio(id, { start: Math.max(0, round(origin.start + delta, 1)) }, { event: "timeline" });
        } else if (mode === "trim-l") {
          const start = clamp(round(origin.start + delta, 1), 0, origin.start + origin.duration - 0.5);
          VS.store.actions.updateAudio(id, {
            start,
            duration: round(origin.duration - (start - origin.start), 1)
          }, { event: "timeline" });
        } else {
          VS.store.actions.updateAudio(id, {
            duration: Math.max(0.5, round(origin.duration + delta, 1))
          }, { event: "timeline" });
        }
      }
    },

    handlePointerUp() {
      if (!this.drag) return;
      if (this.drag.mode !== "scrub") {
        VS.store.actions.endEdit();
        VS.store.notify("preview");
      }
      this.drag = null;
    }
  };

  VS.components = VS.components || {};
  VS.components.timeline = Timeline;
})(window.VS);
