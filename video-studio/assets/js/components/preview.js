/* ==========================================================================
   PreviewCanvas — live stage, caption rendering and transport controls
   ========================================================================== */
(function (VS) {
  "use strict";
  const { icon, esc, fmtTime, clamp, filterCss } = VS.util;

  const Preview = {
    el: null,
    stageW: 400,
    lastClipId: "__",
    lastCaptionId: "__",
    lastTextId: "__",
    resizeTimer: null,

    mount(el) {
      this.el = el;
      this.el.addEventListener("click", (event) => this.handleClick(event));
      this.el.addEventListener("input", (event) => this.handleInput(event));

      VS.store.on("structure", () => this.render());
      VS.store.on("preview", () => this.render());
      VS.store.on("timeline", () => this.render());
      VS.store.on("transport", () => this.updateTransport());
      VS.store.on("time", () => this.updateTime());

      this.render();

      if ("ResizeObserver" in window) {
        const observer = new ResizeObserver(() => {
          window.clearTimeout(this.resizeTimer);
          this.resizeTimer = window.setTimeout(() => {
            this.fitStage();
            this.updateStage();
          }, 70);
        });
        observer.observe(this.el);
      } else {
        window.addEventListener("resize", () => {
          this.fitStage();
          this.updateStage();
        });
      }
    },

    render() {
      if (!this.el) return;
      const { project } = VS.store.state;
      const duration = VS.store.duration();
      const aspect = VS.ASPECTS[project.aspect];
      const clip = VS.store.clipAt(project.playhead);
      const progress = duration ? (project.playhead / duration) * 100 : 0;
      const volume = project.muted ? 0 : project.volume;

      this.el.innerHTML = `
        <div class="stage-topbar">
          <div class="stage-meta">
            <span class="live-dot" aria-hidden="true"></span>
            <span>Preview</span>
            <span class="stage-dim">${project.aspect} · ${project.resolution} · ${project.fps}fps</span>
          </div>
          <div class="stage-tools">
            <button type="button" class="icon-btn icon-btn--sm${VS.store.state.ui.guides ? " is-active" : ""}" data-action="toggle-guides" title="Toggle safe-area guides" aria-label="Toggle safe-area guides">${icon("grid")}</button>
            <button type="button" class="icon-btn icon-btn--sm" data-action="fullscreen" title="Fullscreen preview" aria-label="Fullscreen preview">${icon("expand")}</button>
          </div>
        </div>

        <div class="canvas-wrap">
          <div class="stage-frame${project.playing ? " is-playing" : ""}${VS.store.state.ui.guides ? " show-guides" : ""}" id="stage-frame" style="--stage-ar:${aspect.ratio}">
            <div class="stage-media" id="stage-media"></div>
            <div class="stage-text-layer" id="stage-text-layer"></div>
            <div class="stage-caption-layer" id="stage-caption-layer"></div>
            <div class="stage-safe" aria-hidden="true">
              <span class="safe-box"></span>
              <span class="safe-line safe-line--v1"></span>
              <span class="safe-line safe-line--v2"></span>
              <span class="safe-line safe-line--h1"></span>
              <span class="safe-line safe-line--h2"></span>
            </div>
            <div class="stage-hud">
              <span class="hud-pill">${icon("film")} <span id="hud-clip">${clip ? esc(clip.name) : "No clip"}</span></span>
              <span class="hud-pill hud-pill--muted" id="hud-time">${fmtTime(project.playhead)}</span>
            </div>
            <button type="button" class="stage-play" data-action="toggle-play" aria-label="${project.playing ? "Pause" : "Play"}">
              ${icon(project.playing ? "pause" : "play")}
            </button>
            <span class="stage-watermark">VANTA <span>AI</span></span>
          </div>
        </div>

        <div class="transport">
          <div class="transport-time">
            <span class="timecode" id="timecode">${fmtTime(project.playhead)}</span>
            <span class="time-total">/ ${fmtTime(duration)}</span>
          </div>
          <div class="transport-center">
            <button type="button" class="icon-btn icon-btn--sm" data-action="prev" title="Back 1 second" aria-label="Back 1 second">${icon("skip-back")}</button>
            <button type="button" class="play-btn" id="transport-play" data-action="toggle-play" aria-label="${project.playing ? "Pause" : "Play"}">
              ${icon(project.playing ? "pause" : "play")}
            </button>
            <button type="button" class="icon-btn icon-btn--sm" data-action="next" title="Forward 1 second" aria-label="Forward 1 second">${icon("skip-forward")}</button>
            <input type="range" class="scrubber" id="scrubber" min="0" max="${duration}" step="0.01" value="${project.playhead}" style="--p:${progress}%" aria-label="Playhead">
          </div>
          <div class="transport-right">
            <button type="button" class="icon-btn icon-btn--sm" data-action="toggle-mute" id="mute-btn" title="${project.muted ? "Unmute" : "Mute"}" aria-label="${project.muted ? "Unmute" : "Mute"}">
              ${icon(project.muted ? "volume-x" : "volume")}
            </button>
            <input type="range" class="volume-slider" id="volume" min="0" max="100" step="1" value="${volume}" style="--p:${volume}%" aria-label="Volume">
            <span class="vol-value" id="vol-value">${project.muted ? "Muted" : project.volume + "%"}</span>
          </div>
        </div>`;

      this.fitStage();
      this.updateStage();
      this.updateTime();
    },

    fitStage() {
      if (!this.el) return;
      const wrap = this.el.querySelector(".canvas-wrap");
      const frame = this.el.querySelector("#stage-frame");
      if (!wrap || !frame) return;

      const { project } = VS.store.state;
      const ar = VS.ASPECTS[project.aspect].ratio;
      const availW = Math.max(160, wrap.clientWidth - 44);
      const availH = Math.max(220, wrap.clientHeight - 32);
      let width = availW;
      let height = width / ar;

      if (height > availH) {
        height = availH;
        width = height * ar;
      }

      width *= project.zoom;
      height *= project.zoom;

      frame.style.width = `${Math.round(width)}px`;
      frame.style.height = `${Math.round(height)}px`;
      frame.style.setProperty("--stage-w", `${width}px`);
      this.stageW = width;
    },

    sceneMarkup(scene) {
      return `
        <div class="scene scene--${scene}">
          <span class="scene-orb scene-orb--a"></span>
          <span class="scene-orb scene-orb--b"></span>
          <span class="scene-sun"></span>
          <span class="scene-horizon"></span>
          <span class="scene-grid"></span>
          <span class="scene-figure"></span>
          <span class="scene-product"></span>
          <span class="scene-road"></span>
          <span class="scene-scan"></span>
          <span class="scene-grain"></span>
        </div>`;
    },

    updateStage() {
      if (!this.el) return;
      const state = VS.store.state;
      const { project } = state;
      const time = project.playhead;
      const clip = VS.store.clipAt(time);
      const media = this.el.querySelector("#stage-media");
      const captionsLayer = this.el.querySelector("#stage-caption-layer");
      const textLayer = this.el.querySelector("#stage-text-layer");
      const hud = this.el.querySelector("#hud-clip");
      if (!media || !captionsLayer || !textLayer) return;

      if (hud) hud.textContent = clip ? clip.name : "No clip";

      if (clip) {
        const filter = filterCss(clip.filter);
        const transform = `translate(${clip.x || 0}%, ${clip.y || 0}%) scale(${(clip.scale || 100) / 100}) rotate(${clip.rotation || 0}deg)`;
        media.innerHTML = `
          <div class="stage-clip" style="opacity:${(clip.opacity == null ? 100 : clip.opacity) / 100};transform:${transform};filter:${filter}">
            ${this.sceneMarkup(clip.scene)}
            ${clip.src ? `<video class="stage-video" id="stage-video" src="${esc(clip.src)}" muted playsinline preload="auto" crossorigin="anonymous"></video>` : ""}
            <span class="clip-grain"></span>
          </div>`;
      } else {
        media.innerHTML = `
          <div class="stage-empty">
            <span class="stage-empty-icon">${icon("film")}</span>
            <strong>No clip at the playhead</strong>
            <small>Add media from the bin or move the playhead.</small>
          </div>`;
      }

      this.lastClipId = clip ? clip.id : null;
      this.renderCaptions();
      this.renderTexts();
      this.syncVideo();
    },

    activeCaption() {
      if (!VS.store.state.project.captionsEnabled) return null;
      return VS.store.captionAt(VS.store.state.project.playhead);
    },

    renderCaptions() {
      const layer = this.el.querySelector("#stage-caption-layer");
      if (!layer) return;
      const cap = this.activeCaption();
      this.lastCaptionId = cap ? cap.id : null;
      if (!cap) {
        layer.innerHTML = "";
        return;
      }

      const style = cap.style || VS.store.state.project.captionStyle;
      const words = cap.text.split(/\s+/).filter(Boolean);
      const progress = clamp((VS.store.state.project.playhead - cap.start) / Math.max(0.1, cap.end - cap.start), 0, 0.999);
      const activeIndex = Math.floor(progress * words.length);
      const size = (cap.size || 46) * (this.stageW / 1080);

      layer.innerHTML = `
        <div class="stage-caption cap--${style}" style="top:${cap.y || 82}%;--cap-size:${size.toFixed(2)}px;color:${cap.color || "#fff"}">
          ${words.map((word, index) => `<span class="cap-word${index === activeIndex ? " is-active" : ""}">${esc(word)}</span>`).join(" ")}
        </div>`;
    },

    renderTexts() {
      const layer = this.el.querySelector("#stage-text-layer");
      if (!layer) return;
      const text = VS.store.textAt(VS.store.state.project.playhead);
      this.lastTextId = text ? text.id : null;
      if (!text) {
        layer.innerHTML = "";
        return;
      }
      const size = (text.size || 34) * (this.stageW / 1080);
      layer.innerHTML = `
        <div class="stage-text text-anim--${text.animation || "fade-up"}" style="left:${text.x}%;top:${text.y}%;font-size:${size.toFixed(2)}px;color:${text.color}">
          ${esc(text.text)}
        </div>`;
    },

    updateKaraoke() {
      const cap = this.activeCaption();
      if (!cap || (cap.style || "") !== "karaoke") return;
      const words = this.el.querySelectorAll(".stage-caption .cap-word");
      if (!words.length) return;
      const progress = clamp((VS.store.state.project.playhead - cap.start) / Math.max(0.1, cap.end - cap.start), 0, 0.999);
      const activeIndex = Math.floor(progress * words.length);
      words.forEach((word, index) => word.classList.toggle("is-active", index === activeIndex));
    },

    updateTime() {
      if (!this.el) return;
      const state = VS.store.state;
      const { project } = state;
      const time = project.playhead;
      const duration = VS.store.duration();
      const progress = duration ? (time / duration) * 100 : 0;

      const timecode = this.el.querySelector("#timecode");
      const hudTime = this.el.querySelector("#hud-time");
      const scrubber = this.el.querySelector("#scrubber");
      if (timecode) timecode.textContent = fmtTime(time);
      if (hudTime) hudTime.textContent = fmtTime(time);
      if (scrubber) {
        scrubber.value = String(time);
        scrubber.max = String(duration);
        scrubber.style.setProperty("--p", `${progress}%`);
      }

      const clip = VS.store.clipAt(time);
      const clipId = clip ? clip.id : null;
      const cap = this.activeCaption();
      const capId = cap ? cap.id : null;
      const text = VS.store.textAt(time);
      const textId = text ? text.id : null;

      if (clipId !== this.lastClipId || capId !== this.lastCaptionId || textId !== this.lastTextId) {
        this.updateStage();
      } else if (cap && (cap.style || "") === "karaoke") {
        this.updateKaraoke();
      }

      this.syncVideo();
    },

    syncVideo() {
      const video = this.el.querySelector("#stage-video");
      if (!video) return;
      const state = VS.store.state;
      const clip = VS.store.clipAt(state.project.playhead);
      if (!clip) return;
      const target = (clip.trimStart || 0) + (state.project.playhead - clip.start) * (clip.speed || 1);
      if (Math.abs(video.currentTime - target) > 0.3) {
        try { video.currentTime = Math.max(0, target); } catch (error) { /* metadata pending */ }
      }
      video.playbackRate = clamp(clip.speed || 1, 0.25, 4);
      if (state.project.playing) {
        const playing = video.play();
        if (playing && playing.catch) playing.catch(() => {});
      } else {
        video.pause();
      }
    },

    updateTransport() {
      if (!this.el) return;
      const state = VS.store.state;
      const { project } = state;
      const frame = this.el.querySelector("#stage-frame");
      if (frame) frame.classList.toggle("is-playing", project.playing);

      const playIcons = this.el.querySelectorAll('[data-action="toggle-play"]');
      playIcons.forEach((button) => {
        button.innerHTML = icon(project.playing ? "pause" : "play");
        button.setAttribute("aria-label", project.playing ? "Pause" : "Play");
      });

      const muteBtn = this.el.querySelector("#mute-btn");
      if (muteBtn) {
        muteBtn.innerHTML = icon(project.muted ? "volume-x" : "volume");
        muteBtn.setAttribute("aria-label", project.muted ? "Unmute" : "Mute");
        muteBtn.title = project.muted ? "Unmute" : "Mute";
      }
      const volume = this.el.querySelector("#volume");
      const value = project.muted ? 0 : project.volume;
      if (volume) {
        volume.value = String(value);
        volume.style.setProperty("--p", `${value}%`);
      }
      const volValue = this.el.querySelector("#vol-value");
      if (volValue) volValue.textContent = project.muted ? "Muted" : `${project.volume}%`;
      this.syncVideo();
    },

    handleClick(event) {
      const button = event.target.closest("[data-action]");
      if (!button) return;
      const action = button.dataset.action;
      const state = VS.store.state;

      if (action === "toggle-play") VS.store.actions.togglePlay();
      if (action === "prev") VS.store.actions.seek(state.project.playhead - 1);
      if (action === "next") VS.store.actions.seek(state.project.playhead + 1);
      if (action === "toggle-mute") VS.store.actions.toggleMute();
      if (action === "toggle-guides") VS.store.actions.toggleGuides();
      if (action === "fullscreen") {
        const frame = this.el.querySelector("#stage-frame");
        if (!frame) return;
        if (document.fullscreenElement) {
          document.exitFullscreen();
        } else if (frame.requestFullscreen) {
          frame.requestFullscreen().catch(() => VS.toast("Fullscreen is unavailable here", "warn"));
        }
      }
    },

    handleInput(event) {
      if (event.target.id === "scrubber") {
        VS.store.actions.seek(Number(event.target.value));
      }
      if (event.target.id === "volume") {
        VS.store.actions.setVolume(Number(event.target.value));
      }
    }
  };

  VS.components = VS.components || {};
  VS.components.preview = Preview;
})(window.VS);
