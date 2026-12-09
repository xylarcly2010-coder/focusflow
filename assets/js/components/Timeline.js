/* ==========================================================================
   Timeline — multi-track editor with scrub, drag, trim and zoom
   ========================================================================== */

(function () {
  "use strict";

  const C = window.Cutline;

  const TRACK_HEIGHTS = { caption: 42, video: 64, audio: 48 };

  class Timeline {
    constructor(store) {
      this.store = store;
      this.el = document.getElementById("timeline");
      this.snap = true;
      this._drag = null;
      this._render();
      this._bind();
      this.render();
      store.subscribe((state, kind, detail) => this.onState(state, kind, detail));
    }

    _render() {
      this.el.innerHTML = `
        <div class="timeline-toolbar">
          <div class="timeline-title-group">
            <span class="timeline-kicker">TIMELINE</span>
            <span class="timeline-timecode" id="timeline-timecode">00:00.00</span>
            <span class="timeline-separator"></span>
            <span class="timeline-stats" id="timeline-stats">3 clips · 8 captions · 1 audio</span>
          </div>

          <div class="timeline-tools" role="group" aria-label="Timeline actions">
            <button class="timeline-tool" data-timeline-action="split" type="button" title="Split at playhead (S)">
              ${C.icon("scissors")}<span>Split</span><kbd>S</kbd>
            </button>
            <button class="timeline-tool" data-timeline-action="duplicate" type="button" title="Duplicate selection">
              ${C.icon("copy")}<span>Duplicate</span>
            </button>
            <button class="timeline-tool danger" data-timeline-action="delete" type="button" title="Delete selection (Del)">
              ${C.icon("trash")}<span>Delete</span>
            </button>
            <span class="tool-divider"></span>
            <button class="timeline-tool icon-only is-active" data-timeline-action="snap" type="button" title="Magnetic snapping">
              ${C.icon("magnet")}
            </button>
          </div>

          <div class="timeline-zoom">
            <button class="timeline-zoom-btn" data-zoom-step="-12" type="button" aria-label="Zoom timeline out">${C.icon("zoom-out")}</button>
            <input type="range" id="timeline-zoom" min="30" max="180" step="1" value="72" aria-label="Timeline zoom">
            <button class="timeline-zoom-btn" data-zoom-step="12" type="button" aria-label="Zoom timeline in">${C.icon("zoom-in")}</button>
            <span class="timeline-zoom-value" id="timeline-zoom-value">72 px/s</span>
          </div>
        </div>

        <div class="timeline-body">
          <div class="track-labels">
            <div class="track-label-spacer">
              <span class="track-playhead-icon">${C.icon("clock")}</span>
            </div>
            <div class="track-label" style="height:${TRACK_HEIGHTS.caption}px">
              <span class="track-label-icon caption">${C.icon("captions")}</span>
              <span class="track-label-copy"><strong>Captions</strong><small id="caption-track-count">8 items</small></span>
              <button class="track-eye" id="caption-eye" type="button" title="Toggle captions" aria-label="Toggle captions">${C.icon("eye")}</button>
            </div>
            <div class="track-label" style="height:${TRACK_HEIGHTS.video}px">
              <span class="track-label-icon video">${C.icon("film")}</span>
              <span class="track-label-copy"><strong>Video / AI</strong><small id="video-track-count">3 clips</small></span>
              <span class="track-badge">V1</span>
            </div>
            <div class="track-label" style="height:${TRACK_HEIGHTS.audio}px">
              <span class="track-label-icon audio">${C.icon("music")}</span>
              <span class="track-label-copy"><strong>Audio</strong><small id="audio-track-count">1 track</small></span>
              <span class="track-badge">A1</span>
            </div>
          </div>

          <div class="timeline-scroll" id="timeline-scroll">
            <div class="timeline-content" id="timeline-content">
              <div class="time-ruler" id="time-ruler"></div>
              <div class="track-row track-caption-row" data-track="caption" style="height:${TRACK_HEIGHTS.caption}px"></div>
              <div class="track-row track-video-row" data-track="video" style="height:${TRACK_HEIGHTS.video}px"></div>
              <div class="track-row track-audio-row" data-track="audio" style="height:${TRACK_HEIGHTS.audio}px"></div>
              <div class="playhead" id="playhead">
                <span class="playhead-grip"></span>
                <span class="playhead-line"></span>
              </div>
            </div>
          </div>
        </div>
      `;

      this.scroll = this.el.querySelector("#timeline-scroll");
      this.content = this.el.querySelector("#timeline-content");
      this.ruler = this.el.querySelector("#time-ruler");
      this.captionRow = this.el.querySelector('[data-track="caption"]');
      this.videoRow = this.el.querySelector('[data-track="video"]');
      this.audioRow = this.el.querySelector('[data-track="audio"]');
      this.playhead = this.el.querySelector("#playhead");
      this.timecode = this.el.querySelector("#timeline-timecode");
      this.zoomSlider = this.el.querySelector("#timeline-zoom");
      this.zoomValue = this.el.querySelector("#timeline-zoom-value");
      this.stats = this.el.querySelector("#timeline-stats");
      this.captionEye = this.el.querySelector("#caption-eye");
    }

    _bind() {
      this.el.querySelector(".timeline-tools").addEventListener("click", (event) => {
        const button = event.target.closest("[data-timeline-action]");
        if (!button) return;
        const action = button.dataset.timelineAction;
        if (action === "split") this.store.splitAtPlayhead();
        if (action === "duplicate") this.store.duplicateSelection();
        if (action === "delete") this.store.deleteSelection();
        if (action === "snap") {
          this.snap = !this.snap;
          button.classList.toggle("is-active", this.snap);
          C.toast(this.snap ? "Magnetic snapping on" : "Magnetic snapping off");
        }
      });

      this.el.querySelectorAll("[data-zoom-step]").forEach((button) => {
        button.addEventListener("click", () => {
          this.store.setTimelineZoom(this.store.state.ui.timelineZoom + Number(button.dataset.zoomStep));
        });
      });

      this.zoomSlider.addEventListener("input", () => {
        this.store.setTimelineZoom(Number(this.zoomSlider.value));
      });

      this.captionEye.addEventListener("click", () => {
        this.store.toggleCaptions(!this.store.state.project.captionsEnabled);
      });

      this.content.addEventListener("pointerdown", (event) => this._pointerDown(event));
      this.scroll.addEventListener("wheel", (event) => {
        if (event.ctrlKey) {
          event.preventDefault();
          this.store.setTimelineZoom(this.store.state.ui.timelineZoom - Math.sign(event.deltaY) * 8);
        }
      }, { passive: false });
    }

    onState(state, kind, detail) {
      if (kind === "time") {
        this.updatePlayhead(state);
        this._syncActive();
        return;
      }
      if (kind === "play") {
        this._syncActive();
        return;
      }
      if (kind === "selection") {
        this._syncSelection();
        return;
      }
      if (kind === "ui") {
        if (detail.source === "timeline-zoom") {
          this.render();
        }
        return;
      }
      if (kind === "project") {
        this.render();
      }
    }

    render() {
      const { project, ui } = this.store.state;
      const px = ui.timelineZoom;
      const duration = this.store.duration;
      const scrollLeft = this.scroll.scrollLeft;
      const minWidth = this.scroll.clientWidth || 800;
      const width = Math.max(minWidth, duration * px + 80);

      this.content.style.width = `${Math.round(width)}px`;
      this.content.style.setProperty("--px-per-sec", `${px}px`);
      this.zoomSlider.value = ui.timelineZoom;
      this.zoomValue.textContent = `${Math.round(ui.timelineZoom)} px/s`;
      this.stats.textContent = `${project.clips.length} clips · ${project.captions.length} captions · ${project.audio.length} audio`;
      this.el.querySelector("#video-track-count").textContent = `${project.clips.length} clips`;
      this.el.querySelector("#caption-track-count").textContent = `${project.captions.length} items`;
      this.el.querySelector("#audio-track-count").textContent = `${project.audio.length} tracks`;
      this.captionEye.innerHTML = project.captionsEnabled ? C.icon("eye") : C.icon("eye-off");
      this.captionEye.classList.toggle("is-off", !project.captionsEnabled);

      this.ruler.innerHTML = this._rulerMarkup(duration, px);
      this.captionRow.innerHTML = this._captionMarkup(project, px) + this._emptyTrackMarkup(project.captions.length, "Captions appear here");
      this.videoRow.innerHTML = this._videoMarkup(project, px) + this._emptyTrackMarkup(project.clips.length, "Drop a clip here");
      this.audioRow.innerHTML = this._audioMarkup(project, px) + this._emptyTrackMarkup(project.audio.length, "Add music or voiceover");

      this._syncSelection();
      this.updatePlayhead(this.store.state);
      this._syncActive();
      this.scroll.scrollLeft = scrollLeft;
    }

    _rulerMarkup(duration, px) {
      const parts = [];
      const total = Math.ceil(duration);
      for (let second = 0; second <= total; second += 1) {
        const left = second * px;
        const major = second % 5 === 0;
        const label = `${String(Math.floor(second / 60)).padStart(2, "0")}:${String(second % 60).padStart(2, "0")}`;
        parts.push(`
          <span class="ruler-tick ${major ? "is-major" : ""}" style="left:${left}px">
            ${major ? `<span class="ruler-label">${label}</span>` : ""}
          </span>
        `);
      }
      return parts.join("");
    }

    _emptyTrackMarkup(count, text) {
      return count ? "" : `<span class="track-empty-hint">${C.escapeHtml(text)}</span>`;
    }

    _captionMarkup(project, px) {
      return [...project.captions]
        .sort((a, b) => a.start - b.start)
        .map((caption) => {
          const left = caption.start * px;
          const width = Math.max(18, (caption.end - caption.start) * px);
          const isTitle = caption.kind === "title";
          return `
            <div class="timeline-item caption-item ${isTitle ? "is-title" : ""}" data-type="caption" data-id="${caption.id}"
                 style="left:${left}px;width:${width}px" role="button" tabindex="0" aria-label="${C.escapeHtml(caption.text)}">
              <span class="caption-item-dot"></span>
              <span class="timeline-item-label">${C.escapeHtml(caption.text)}</span>
              <span class="trim-handle left" data-edge="left"></span>
              <span class="trim-handle right" data-edge="right"></span>
            </div>
          `;
        }).join("");
    }

    _videoMarkup(project, px) {
      return [...project.clips]
        .sort((a, b) => a.start - b.start)
        .map((clip) => {
          const left = clip.start * px;
          const width = Math.max(30, clip.duration * px);
          return `
            <div class="timeline-item video-item" data-type="clip" data-id="${clip.id}"
                 style="left:${left}px;width:${width}px;${C.sceneStyle(clip.scene, clip.palette)}" role="button" tabindex="0" aria-label="${C.escapeHtml(clip.name)}">
              <span class="clip-thumb" style="${C.sceneStyle(clip.scene, clip.palette)}">
                <span class="clip-thumb-glow"></span>
              </span>
              <span class="video-item-copy">
                <strong>${C.escapeHtml(clip.name)}</strong>
                <small>${clip.duration.toFixed(1)}s${clip.generated ? " · AI" : ""}${clip.speed !== 1 ? ` · ${clip.speed}×` : ""}</small>
              </span>
              <span class="video-item-badge">${clip.videoUrl ? "MP4" : clip.generated ? "AI" : "STK"}</span>
              <span class="trim-handle left" data-edge="left"></span>
              <span class="trim-handle right" data-edge="right"></span>
            </div>
          `;
        }).join("");
    }

    _audioMarkup(project, px) {
      return [...project.audio]
        .sort((a, b) => a.start - b.start)
        .map((track) => {
          const left = track.start * px;
          const width = Math.max(40, track.duration * px);
          const bars = Array.from({ length: 52 }, (_, index) => {
            const height = 16 + ((index * 19 + (track.seed || 7) * 11) % 72);
            return `<i style="height:${height}%"></i>`;
          }).join("");
          return `
            <div class="timeline-item audio-item" data-type="audio" data-id="${track.id}"
                 style="left:${left}px;width:${width}px;--audio-color:${track.color || "#22d3ee"}" role="button" tabindex="0" aria-label="${C.escapeHtml(track.name)}">
              <span class="audio-waveform">${bars}</span>
              <span class="audio-item-label">${C.escapeHtml(track.name)}</span>
              <span class="trim-handle right" data-edge="right"></span>
            </div>
          `;
        }).join("");
    }

    updatePlayhead(state) {
      const px = state.ui.timelineZoom;
      const left = state.ui.currentTime * px;
      this.playhead.style.transform = `translateX(${left}px)`;
      this.timecode.textContent = C.formatTimecode(state.ui.currentTime);
      if (state.ui.playing) {
        const viewportRight = this.scroll.scrollLeft + this.scroll.clientWidth;
        if (left > viewportRight - 48) {
          this.scroll.scrollLeft = Math.max(0, left - this.scroll.clientWidth * 0.3);
        }
      }
    }

    _syncSelection() {
      const selection = this.store.state.ui.selection;
      this.content.querySelectorAll(".timeline-item").forEach((item) => {
        item.classList.toggle(
          "is-selected",
          Boolean(selection && item.dataset.type === selection.type && item.dataset.id === selection.id)
        );
      });
    }

    _syncActive() {
      const state = this.store.state;
      const time = state.ui.currentTime;
      const activeClip = this.store.activeClipAt(time);
      const activeCaptionIds = new Set(this.store.activeCaptionsAt(time).map((caption) => caption.id));
      const activeAudio = this.store.activeAudio;
      this.content.querySelectorAll(".timeline-item").forEach((item) => {
        let active = false;
        if (item.dataset.type === "clip") active = activeClip?.id === item.dataset.id;
        if (item.dataset.type === "caption") active = activeCaptionIds.has(item.dataset.id);
        if (item.dataset.type === "audio") active = activeAudio?.id === item.dataset.id;
        item.classList.toggle("is-active", active);
      });
      this.playhead.classList.toggle("is-playing", state.ui.playing);
    }

    /* ------------------------------------------------------------- interactions */

    _pointerDown(event) {
      if (event.button !== 0) return;
      const handle = event.target.closest(".trim-handle");
      const item = event.target.closest(".timeline-item");
      const onRuler = event.target.closest(".time-ruler");
      const onPlayhead = event.target.closest(".playhead");

      if (handle && item) {
        event.preventDefault();
        this._startTrim(event, item, handle.dataset.edge);
        return;
      }
      if (item) {
        event.preventDefault();
        this.store.select(item.dataset.type, item.dataset.id);
        this._startDrag(event, item);
        return;
      }
      if (onRuler || onPlayhead) {
        event.preventDefault();
        this._startScrub(event);
      }
    }

    _timeFromEvent(event) {
      const rect = this.content.getBoundingClientRect();
      return C.clamp((event.clientX - rect.left) / this.store.state.ui.timelineZoom, 0, this.store.duration);
    }

    _startScrub(event) {
      const seek = (moveEvent) => this.store.seek(this._timeFromEvent(moveEvent));
      seek(event);
      const onMove = (moveEvent) => seek(moveEvent);
      const onUp = () => {
        window.removeEventListener("pointermove", onMove);
        window.removeEventListener("pointerup", onUp);
      };
      window.addEventListener("pointermove", onMove);
      window.addEventListener("pointerup", onUp, { once: true });
    }

    _snapTime(time) {
      if (!this.snap) return time;
      return Math.round(time * 10) / 10;
    }

    _startDrag(event, item) {
      const type = item.dataset.type;
      const id = item.dataset.id;
      const selected = this.store.selected;
      if (!selected || selected.id !== id) return;
      const startX = event.clientX;
      const original = this._itemTiming(type, id);
      if (!original) return;
      const px = this.store.state.ui.timelineZoom;
      let moved = false;
      let nextStart = original.start;
      const tip = document.createElement("div");
      tip.className = "timeline-drag-tip";
      tip.textContent = C.formatTimecode(original.start);
      this.content.appendChild(tip);

      const onMove = (moveEvent) => {
        const delta = (moveEvent.clientX - startX) / px;
        if (Math.abs(moveEvent.clientX - startX) > 2) moved = true;
        nextStart = C.clamp(this._snapTime(original.start + delta), 0, Math.max(0, this.store.duration - original.duration));
        item.style.left = `${nextStart * px}px`;
        tip.textContent = `${C.formatTimecode(nextStart)} → ${C.formatTimecode(nextStart + original.duration)}`;
        tip.style.left = `${nextStart * px + 8}px`;
      };
      const onUp = () => {
        window.removeEventListener("pointermove", onMove);
        window.removeEventListener("pointerup", onUp);
        tip.remove();
        if (!moved) return;
        if (type === "clip") this.store.moveClip(id, nextStart);
        if (type === "caption") this.store.moveCaption(id, nextStart);
        if (type === "audio") this.store.moveAudio(id, nextStart);
      };
      window.addEventListener("pointermove", onMove);
      window.addEventListener("pointerup", onUp, { once: true });
    }

    _startTrim(event, item, edge) {
      const type = item.dataset.type;
      const id = item.dataset.id;
      const original = this._itemTiming(type, id);
      if (!original) return;
      const px = this.store.state.ui.timelineZoom;
      const startX = event.clientX;
      let deltaSeconds = 0;
      const tip = document.createElement("div");
      tip.className = "timeline-drag-tip";
      tip.textContent = C.formatTimecode(original.start);
      this.content.appendChild(tip);

      const onMove = (moveEvent) => {
        deltaSeconds = (moveEvent.clientX - startX) / px;
        if (type === "clip") {
          const minDuration = 0.35;
          const maxDuration = (original.sourceDuration - original.trimStart) / original.speed;
          if (edge === "left") {
            const allowed = C.clamp(deltaSeconds, -original.trimStart / original.speed, original.duration - minDuration);
            item.style.left = `${(original.start + allowed) * px}px`;
            item.style.width = `${Math.max(10, (original.duration - allowed) * px)}px`;
            tip.textContent = `${C.formatTimecode(original.start + allowed)} → ${C.formatTimecode(original.start + original.duration)}`;
            tip.style.left = `${(original.start + allowed) * px + 8}px`;
          } else {
            const allowed = C.clamp(deltaSeconds, -(original.duration - minDuration), maxDuration - original.duration);
            item.style.width = `${Math.max(10, (original.duration + allowed) * px)}px`;
            tip.textContent = `${C.formatTimecode(original.start)} → ${C.formatTimecode(original.start + original.duration + allowed)}`;
            tip.style.left = `${original.start * px + 8}px`;
          }
        } else if (type === "caption") {
          if (edge === "left") {
            const allowed = C.clamp(deltaSeconds, -original.start, original.duration - 0.3);
            item.style.left = `${(original.start + allowed) * px}px`;
            item.style.width = `${Math.max(10, (original.duration - allowed) * px)}px`;
            tip.textContent = `${C.formatTimecode(original.start + allowed)} → ${C.formatTimecode(original.start + original.duration)}`;
          } else {
            const allowed = C.clamp(deltaSeconds, -(original.duration - 0.3), this.store.duration - original.start - original.duration);
            item.style.width = `${Math.max(10, (original.duration + allowed) * px)}px`;
            tip.textContent = `${C.formatTimecode(original.start)} → ${C.formatTimecode(original.start + original.duration + allowed)}`;
          }
          tip.style.left = `${original.start * px + 8}px`;
        } else if (type === "audio" && edge === "right") {
          const allowed = C.clamp(deltaSeconds, -(original.duration - 0.4), this.store.duration - original.start - original.duration);
          item.style.width = `${Math.max(14, (original.duration + allowed) * px)}px`;
          tip.textContent = `${C.formatTimecode(original.start)} → ${C.formatTimecode(original.start + original.duration + allowed)}`;
          tip.style.left = `${original.start * px + 8}px`;
        }
      };
      const onUp = () => {
        window.removeEventListener("pointermove", onMove);
        window.removeEventListener("pointerup", onUp);
        tip.remove();
        if (Math.abs(deltaSeconds) < 0.03) return;
        if (type === "clip") this.store.trimClip(id, edge, deltaSeconds);
        if (type === "caption") this.store.trimCaption(id, edge, deltaSeconds);
        if (type === "audio" && edge === "right") {
          const track = this.store.state.project.audio.find((entry) => entry.id === id);
          if (track) {
            this.store.updateAudio(id, {
              duration: C.clamp(track.duration + deltaSeconds, 0.4, this.store.duration - track.start)
            }, { source: "timeline-trim" });
          }
        }
      };
      window.addEventListener("pointermove", onMove);
      window.addEventListener("pointerup", onUp, { once: true });
    }

    _itemTiming(type, id) {
      const project = this.store.state.project;
      if (type === "clip") {
        const clip = project.clips.find((entry) => entry.id === id);
        if (!clip) return null;
        return {
          start: clip.start,
          duration: clip.duration,
          trimStart: clip.trimStart,
          sourceDuration: clip.sourceDuration,
          speed: clip.speed || 1
        };
      }
      if (type === "caption") {
        const caption = project.captions.find((entry) => entry.id === id);
        if (!caption) return null;
        return { start: caption.start, duration: caption.end - caption.start };
      }
      if (type === "audio") {
        const track = project.audio.find((entry) => entry.id === id);
        if (!track) return null;
        return { start: track.start, duration: track.duration };
      }
      return null;
    }
  }

  C.Timeline = Timeline;
})();
