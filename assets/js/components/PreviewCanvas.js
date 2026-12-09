/* ==========================================================================
   PreviewCanvas — live program monitor, transport and caption compositor
   --------------------------------------------------------------------------
   Scene art is drawn locally with Canvas 2D. No external video files are used,
   so the preview always has something to show. To use real footage later, swap
   drawScene() for a <video> element or WebCodecs frame source.
   ========================================================================== */

(function () {
  "use strict";

  const C = window.Cutline;

  const FILTERS = {
    none: "none",
    cinematic: "contrast(1.08) saturate(1.12) brightness(.95)",
    warm: "sepia(.16) saturate(1.28) contrast(1.03)",
    mono: "grayscale(1) contrast(1.12)",
    neon: "saturate(1.52) contrast(1.12) hue-rotate(-6deg)",
    vhs: "contrast(1.07) saturate(1.2) sepia(.08)"
  };

  const RATIOS = {
    "9:16": { ratio: 9 / 16, width: 720, height: 1280 },
    "16:9": { ratio: 16 / 9, width: 1280, height: 720 },
    "1:1": { ratio: 1, width: 960, height: 960 }
  };

  function rgba(hex, alpha = 1) {
    if (!hex || typeof hex !== "string") return `rgba(255,255,255,${alpha})`;
    const clean = hex.replace("#", "");
    const full = clean.length === 3 ? clean.split("").map((char) => char + char).join("") : clean;
    const value = parseInt(full, 16);
    const r = (value >> 16) & 255;
    const g = (value >> 8) & 255;
    const b = value & 255;
    return `rgba(${r},${g},${b},${alpha})`;
  }

  class PreviewCanvas {
    constructor(store) {
      this.store = store;
      this.el = document.getElementById("preview-area");
      this._activeCaptionKey = "";
      this._lastAspect = "";
      this._lastTimecode = "";
      this._render();

      this.canvas = this.el.querySelector("#preview-canvas");
      this.ctx = this.canvas.getContext("2d");
      this.video = this.el.querySelector("#preview-video");
      this.audio = this.el.querySelector("#narration-audio");
      this._videoSrc = "";
      this.scroll = this.el.querySelector("#preview-scroll");
      this.stage = this.el.querySelector("#preview-stage");
      this.sceneLayer = this.el.querySelector("#scene-layer");
      this.overlayLayer = this.el.querySelector("#overlay-layer");
      this.playBtn = this.el.querySelector("#play-btn");
      this.timecode = this.el.querySelector("#current-timecode");
      this.durationEl = this.el.querySelector("#total-duration");
      this.muteBtn = this.el.querySelector("#mute-btn");
      this.volume = this.el.querySelector("#master-volume");
      this.clipName = this.el.querySelector("#stage-clip-name");
      this.stageBadge = this.el.querySelector("#stage-badge");

      this._bind();
      this._setupResize();
      this.sync(store.state);
      this.store.subscribe((state, kind, detail) => this.onState(state, kind, detail));
      requestAnimationFrame(() => this.layoutStage());
    }

    _render() {
      this.el.innerHTML = `
        <div class="preview-toolbar">
          <div class="monitor-label">
            <span class="monitor-dot"></span>
            PROGRAM MONITOR
          </div>
          <div class="monitor-meta">
            <span id="preview-aspect-pill">9:16</span>
            <span>1080p</span>
            <span>30 fps</span>
            <span class="monitor-quality">4:2:0</span>
          </div>
        </div>

        <div class="preview-scroll" id="preview-scroll">
          <div class="stage-shell" id="stage-shell">
            <div class="preview-stage" id="preview-stage">
              <div class="scene-layer" id="scene-layer">
                <canvas id="preview-canvas" aria-label="Video preview canvas"></canvas>
                <video id="preview-video" class="preview-video" autoplay muted playsinline preload="auto"></video>
                <audio id="narration-audio" preload="auto"></audio>
              </div>
              <div class="stage-grade" aria-hidden="true"></div>
              <div class="stage-grain" aria-hidden="true"></div>
              <div class="stage-vignette" aria-hidden="true"></div>
              <div class="overlay-layer" id="overlay-layer" aria-live="off"></div>
              <div class="safe-frame" aria-hidden="true"></div>
              <div class="stage-hud">
                <span class="stage-hud-left" id="stage-clip-name">Neon Tokyo</span>
                <span class="stage-hud-right" id="stage-badge"><i></i> AI</span>
              </div>
              <div class="stage-watermark">CUTLINE</div>
              <div class="stage-empty" id="stage-empty" hidden>
                <span class="stage-empty-icon">${C.icon("film")}</span>
                <strong>Empty timeline</strong>
                <p>Generate a clip or add media to begin.</p>
              </div>
            </div>
          </div>
        </div>

        <div class="transport">
          <div class="transport-left">
            <button class="transport-skip" id="skip-back" type="button" title="Back 1 second" aria-label="Back 1 second">
              <span class="skip-glyph">−1s</span>
            </button>
            <button class="play-btn" id="play-btn" type="button" title="Play / pause (Space)" aria-label="Play">
              ${C.icon("play")}
            </button>
            <button class="transport-skip" id="skip-forward" type="button" title="Forward 1 second" aria-label="Forward 1 second">
              <span class="skip-glyph">+1s</span>
            </button>
            <div class="time-readout">
              <span class="timecode" id="current-timecode">00:01.15</span>
              <span class="time-divider">/</span>
              <span class="duration" id="total-duration">00:24.00</span>
            </div>
            <span class="transport-divider" aria-hidden="true"></span>
            <span class="transport-status"><span class="status-dot"></span><span id="transport-status-text">Ready</span></span>
          </div>

          <div class="transport-right">
            <button class="icon-btn volume-btn" id="mute-btn" type="button" title="Mute" aria-label="Mute">
              ${C.icon("volume")}
            </button>
            <input type="range" id="master-volume" class="volume-range" min="0" max="100" value="72" aria-label="Master volume">
            <span class="volume-label" id="volume-label">72</span>
            <button class="icon-btn" id="fullscreen-btn" type="button" title="Fullscreen preview" aria-label="Fullscreen preview">
              ${C.icon("expand")}
            </button>
          </div>
        </div>
      `;
    }

    _bind() {
      this.playBtn.addEventListener("click", () => this.store.togglePlay());
      this.el.querySelector("#skip-back").addEventListener("click", () => {
        this.store.seek(this.store.state.ui.currentTime - 1);
      });
      this.el.querySelector("#skip-forward").addEventListener("click", () => {
        this.store.seek(this.store.state.ui.currentTime + 1);
      });
      this.stage.addEventListener("click", (event) => {
        if (event.target.closest(".stage-empty")) return;
        this.store.togglePlay();
      });
      this.muteBtn.addEventListener("click", () => this.store.toggleMute());
      this.video.addEventListener("loadedmetadata", () => {
        if (this._videoSeek != null && Number.isFinite(this.video.duration)) {
          try {
            this.video.currentTime = Math.min(this._videoSeek, Math.max(0, this.video.duration - 0.05));
          } catch {
            /* ignore seek-before-play restrictions */
          }
          this._videoSeek = null;
        }
        if (this._videoAutoplayPending) {
          this._videoAutoplayPending = false;
          const playPromise = this.video.play();
          if (playPromise?.catch) playPromise.catch(() => {});
        }
      });
      this.audio.addEventListener("loadedmetadata", () => {
        if (this._audioSeekPending != null && Number.isFinite(this.audio.duration)) {
          try {
            this.audio.currentTime = Math.min(this._audioSeekPending, this.audio.duration);
          } catch {
            /* ignore seek restrictions */
          }
          this._audioSeekPending = null;
        }
      });
      this.volume.addEventListener("input", () => this.store.setVolume(Number(this.volume.value)));
      this.el.querySelector("#fullscreen-btn").addEventListener("click", () => {
        const target = this.el.querySelector("#stage-shell");
        if (!document.fullscreenElement) {
          target.requestFullscreen?.().catch(() => C.toast("Fullscreen is unavailable in this browser", { type: "warn" }));
        } else {
          document.exitFullscreen?.();
        }
      });
    }

    _setupResize() {
      if (typeof ResizeObserver !== "undefined") {
        this._resizeObserver = new ResizeObserver(() => this.layoutStage());
        this._resizeObserver.observe(this.scroll);
      }
      window.addEventListener("resize", () => this.layoutStage());
    }

    onState(state, kind) {
      if (kind === "time") {
        this.updateTime(state);
        this.draw(state);
        this.renderOverlays(state, true);
        return;
      }
      if (kind === "play") {
        this.updateTransport(state);
        this.syncAudio(state);
        return;
      }
      if (kind === "selection") {
        this.draw(state);
        return;
      }
      if (kind === "project" || kind === "ui") {
        this.sync(state);
      }
    }

    sync(state) {
      const aspect = state.project.aspect;
      if (aspect !== this._lastAspect) {
        this._lastAspect = aspect;
        this.el.querySelector("#preview-aspect-pill").textContent = aspect;
        this.layoutStage();
      }
      this.updateTransport(state);
      this.updateTime(state);
      this.draw(state);
      this.renderOverlays(state, false);
    }

    layoutStage() {
      if (!this.scroll || !this.stage) return;
      const aspect = this.store.state.project.aspect;
      const config = RATIOS[aspect] || RATIOS["9:16"];
      const rect = this.scroll.getBoundingClientRect();
      const availableWidth = Math.max(160, rect.width - 42);
      const availableHeight = Math.max(220, rect.height - 24);
      let height = availableHeight;
      let width = height * config.ratio;
      if (width > availableWidth) {
        width = availableWidth;
        height = width / config.ratio;
      }
      const zoom = this.store.state.ui.previewZoom;
      width *= zoom;
      height *= zoom;
      this.stage.style.width = `${Math.round(width)}px`;
      this.stage.style.height = `${Math.round(height)}px`;
      this.stage.dataset.aspect = aspect;

      if (this.canvas.width !== config.width || this.canvas.height !== config.height) {
        this.canvas.width = config.width;
        this.canvas.height = config.height;
      }
      this.draw(this.store.state);
    }

    updateTransport(state) {
      const { ui } = state;
      this.playBtn.innerHTML = ui.playing ? C.icon("pause") : C.icon("play");
      this.playBtn.classList.toggle("is-playing", ui.playing);
      this.playBtn.setAttribute("aria-label", ui.playing ? "Pause" : "Play");
      this.el.querySelector("#transport-status-text").textContent = ui.playing ? "Playing" : "Ready";
      this.el.querySelector(".transport-status").classList.toggle("is-live", ui.playing);
      this.muteBtn.innerHTML = ui.muted || ui.masterVolume === 0 ? C.icon("volume-x") : C.icon("volume");
      this.muteBtn.classList.toggle("is-muted", ui.muted || ui.masterVolume === 0);
      this.volume.value = ui.masterVolume;
      this.el.querySelector("#volume-label").textContent = ui.muted ? "Muted" : String(ui.masterVolume);
      this.volume.disabled = ui.muted;
      if (this.video) {
        this.video.muted = true;
        this.video.volume = 1;
      }
    }

    syncAudio(state) {
      const audio = this.audio;
      if (!audio) return;
      const track = state.project.audio.find(
        (item) => item.audioUrl || item.src || item.name === "AI Narration"
      );
      const source = track ? (track.audioUrl || track.src) : null;

      if (!source) {
        if (!audio.paused) audio.pause();
        audio.removeAttribute("src");
        audio.load();
        this._audioSrc = "";
        return;
      }

      if (this._audioSrc !== source) {
        this._audioSrc = source;
        this._audioSeekPending = state.ui.currentTime;
        audio.src = source;
        audio.load();
      }

      audio.muted = state.ui.muted || state.ui.masterVolume === 0;
      audio.volume = C.clamp(state.ui.masterVolume / 100, 0, 1);

      const target = C.clamp(
        state.ui.currentTime,
        0,
        Math.max(0, (audio.duration || track.duration || 0) - 0.01)
      );
      if (this._audioSeekPending == null && Math.abs(audio.currentTime - target) > 0.25) {
        try {
          audio.currentTime = target;
        } catch {
          this._audioSeekPending = target;
        }
      }

      if (state.ui.playing && audio.paused) {
        const playPromise = audio.play();
        if (playPromise?.catch) playPromise.catch(() => {});
      } else if (!state.ui.playing && !audio.paused) {
        audio.pause();
      }
    }

    updateTime(state) {
      const time = state.ui.currentTime;
      const code = C.formatTimecode(time);
      if (code !== this._lastTimecode) {
        this._lastTimecode = code;
        this.timecode.textContent = code;
      }
      this.durationEl.textContent = C.formatTimecode(this.store.duration);
      this.syncAudio(state);
    }

    resolvePreviewClip(state) {
      const project = this.store.state.project;
      const active = this.store.activeClipAt(state.ui.currentTime);
      if (active) return active;

      const selected = this.store.selected;
      if (selected?.type === "clip" && this.videoSource(selected.item)) return selected.item;

      const withVideo = project.clips.filter((clip) => this.videoSource(clip));
      return withVideo[withVideo.length - 1] || null;
    }

    videoSource(clip) {
      if (!clip) return null;
      return clip.src || clip.videoUrl || clip.remoteVideoUrl || null;
    }

    draw(state) {
      const ctx = this.ctx;
      if (!ctx) return;
      const w = this.canvas.width;
      const h = this.canvas.height;
      const clip = this.resolvePreviewClip(state);
      const hasClips = this.store.state.project.clips.length > 0;
      const hasVideo = Boolean(clip && this.videoSource(clip));
      const empty = this.el.querySelector("#stage-empty");
      if (empty) empty.hidden = hasClips || hasVideo;
      this.sceneLayer.classList.toggle("is-empty", !hasClips && !hasVideo);
      this.stage.classList.toggle("is-empty", !hasClips && !hasVideo);

      if (!clip) {
        this.sceneLayer.classList.remove("is-video");
        if (this.video) this.video.pause();
        this.drawStandby(ctx, w, h, state.ui.currentTime);
        this.sceneLayer.style.filter = "none";
        this.sceneLayer.style.transform = "none";
        this.sceneLayer.style.opacity = "1";
        this.clipName.textContent = "No active clip";
        this.stageBadge.innerHTML = "<i></i> STANDBY";
        this.stageBadge.classList.remove("is-ai");
        return;
      }

      const inRange =
        state.ui.currentTime >= clip.start &&
        state.ui.currentTime < clip.start + clip.duration;
      const local = inRange ? Math.max(0, state.ui.currentTime - clip.start) : 0;
      const styleLocal = inRange ? local : Math.min(0.6, Math.max(0.2, clip.duration));
      const progress = C.clamp(local / Math.max(0.001, clip.duration), 0, 1);
      const source = this.videoSource(clip);

      if (source) {
        this.sceneLayer.classList.add("is-video");
        this.syncVideo(clip, state, local, inRange);
        this.applyClipStyle(clip, styleLocal);
        this.clipName.textContent = clip.name;
        this.stageBadge.innerHTML = "<i></i> AI VIDEO";
        this.stageBadge.classList.add("is-ai");
        return;
      }

      this.sceneLayer.classList.remove("is-video");
      if (this.video) this.video.pause();
      this.drawScene(ctx, w, h, clip, progress, state.ui.currentTime);
      this.applyClipStyle(clip, styleLocal);

      this.clipName.textContent = clip.name;
      const isAI = clip.generated;
      this.stageBadge.innerHTML = `<i></i> ${isAI ? "AI" : "STOCK"}`;
      this.stageBadge.classList.toggle("is-ai", Boolean(isAI));
    }

    applyClipStyle(clip, local) {
      const transform = clip.transform || { x: 0, y: 0, scale: 1, rotation: 0, opacity: 1 };
      let animScale = 1;
      let animY = 0;
      let animOpacity = 1;
      if (clip.animation === "fade") animOpacity = Math.min(1, local / 0.35);
      if (clip.animation === "slide") animY = (1 - Math.min(1, local / 0.5)) * 7;
      if (clip.animation === "zoom") animScale = 1.08 - 0.08 * Math.min(1, local / 0.55);
      if (clip.animation === "glitch" && local < 0.2) {
        animY = (C.hash(Math.floor(local * 60)) - 0.5) * 3;
      }

      this.sceneLayer.style.filter = FILTERS[clip.filter] || "none";
      this.sceneLayer.style.transform = [
        `translate(${transform.x || 0}%, ${(transform.y || 0) + animY}%)`,
        `scale(${(transform.scale || 1) * animScale})`,
        `rotate(${transform.rotation || 0}deg)`
      ].join(" ");
      this.sceneLayer.style.opacity = String((transform.opacity ?? 1) * animOpacity);
    }

    syncVideo(clip, state, local, timeSynced = true) {
      const video = this.video;
      if (!video) return;
      const source = this.videoSource(clip);
      if (!source) return;

      if (this._videoSrc !== source) {
        this._videoSrc = source;
        this._videoSeek = timeSynced ? local : 0;
        this._videoAutoplayPending = true;
        video.autoplay = true;
        video.muted = true;
        video.playsInline = true;
        video.setAttribute("autoplay", "");
        video.setAttribute("muted", "");
        video.setAttribute("playsinline", "");
        video.src = source;
        video.load();
      }

      video.loop = true;
      video.muted = true;
      video.playsInline = true;
      video.volume = 1;

      if (timeSynced && this._videoAutoplayPending !== true) {
        const seekTo = Math.min(local, Math.max(0, (video.duration || clip.duration) - 0.05));
        if (Math.abs(video.currentTime - seekTo) > 0.35) {
          try {
            video.currentTime = seekTo;
          } catch {
            this._videoSeek = seekTo;
          }
        }
      }

      // Newly generated clips autoplay immediately; after that the transport owns playback.
      if (this._videoAutoplayPending) return;
      if (state.ui.playing && video.paused) {
        const playPromise = video.play();
        if (playPromise?.catch) playPromise.catch(() => {});
      } else if (!state.ui.playing && !video.paused) {
        video.pause();
      }
    }

    renderOverlays(state, timeOnly = false) {
      const { project, ui } = state;
      const active = this.store.activeCaptionsAt(ui.currentTime);
      const visible = active.filter((caption) => caption.kind === "title" || project.captionsEnabled);
      const key = visible
        .map((caption) => `${caption.id}:${caption.text}:${project.captionStyle}:${caption.kind}:${caption.animation}:${caption.color || ""}:${caption.font || ""}:${caption.position || ""}`)
        .join("|") + `::${project.captionsEnabled}`;

      if (timeOnly && key === this._activeCaptionKey) {
        this.updateKaraoke(visible, ui.currentTime);
        return;
      }

      this._activeCaptionKey = key;
      this.overlayLayer.innerHTML = "";

      visible.forEach((caption) => {
        if (caption.kind === "title") {
          const title = document.createElement("div");
          title.className = `preview-title ${caption.titleStyle || "title-bold"} anim-${caption.animation || "pop"}`;
          title.style.color = caption.color || "";
          if (caption.font) title.style.fontFamily = caption.font;
          if (caption.scale) title.style.fontSize = `${caption.scale}em`;
          if (caption.opacity !== undefined) title.style.opacity = caption.opacity;
          title.textContent = caption.text;
          this.overlayLayer.appendChild(title);
          return;
        }

        const wrapper = document.createElement("div");
        wrapper.className = [
          "preview-caption",
          `cap-${project.captionStyle}`,
          `pos-${caption.position || "bottom"}`,
          `anim-${caption.animation || "pop"}`
        ].join(" ");
        if (caption.color) wrapper.style.setProperty("--cap-color", caption.color);
        if (caption.font) wrapper.style.setProperty("--cap-font", caption.font);
        if (caption.scale) wrapper.style.setProperty("--cap-scale", caption.scale);
        if (caption.opacity !== undefined) wrapper.style.setProperty("--cap-opacity", caption.opacity);
        if (caption.rotation) wrapper.style.setProperty("--cap-rotate", `${caption.rotation}deg`);

        const text = document.createElement("span");
        text.className = "caption-text";
        const words = caption.text.split(/\s+/).filter(Boolean);
        words.forEach((word, index) => {
          const span = document.createElement("span");
          span.className = "caption-word";
          span.dataset.index = String(index);
          const cleaned = word.replace(/[^\w']/g, "").toLowerCase();
          const emphasis = (caption.emphasis || "").toLowerCase();
          if (emphasis && (cleaned === emphasis || (emphasis.length > 3 && cleaned.includes(emphasis)))) {
            span.classList.add("is-emphasis");
          }
          span.textContent = word;
          text.appendChild(span);
          if (index < words.length - 1) text.appendChild(document.createTextNode(" "));
        });
        wrapper.appendChild(text);
        this.overlayLayer.appendChild(wrapper);
      });

      this.updateKaraoke(visible.filter((caption) => caption.kind !== "title"), ui.currentTime);
    }

    updateKaraoke(visible, time) {
      const style = this.store.state.project.captionStyle;
      if (style !== "karaoke") return;
      this.overlayLayer.querySelectorAll(".preview-caption.cap-karaoke").forEach((element, captionIndex) => {
        const caption = visible[captionIndex];
        if (!caption) return;
        const words = element.querySelectorAll(".caption-word");
        if (!words.length) return;
        const progress = C.clamp((time - caption.start) / Math.max(0.001, caption.end - caption.start), 0, 0.999);
        const activeIndex = Math.floor(progress * words.length);
        words.forEach((word, index) => word.classList.toggle("is-active", index === activeIndex));
      });
    }

    /* --------------------------------------------------------------- scene art */

    drawStandby(ctx, w, h, time) {
      const g = ctx.createLinearGradient(0, 0, 0, h);
      g.addColorStop(0, "#08090f");
      g.addColorStop(0.55, "#0d0b18");
      g.addColorStop(1, "#08090f");
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, w, h);

      const cx = w * 0.5;
      const cy = h * 0.47;
      const glow = ctx.createRadialGradient(cx, cy, 0, cx, cy, w * 0.5);
      glow.addColorStop(0, "rgba(139,92,246,.16)");
      glow.addColorStop(0.5, "rgba(34,211,238,.05)");
      glow.addColorStop(1, "rgba(0,0,0,0)");
      ctx.fillStyle = glow;
      ctx.fillRect(0, 0, w, h);

      ctx.strokeStyle = "rgba(255,255,255,.08)";
      ctx.lineWidth = Math.max(1, w * 0.002);
      for (let i = 0; i < 6; i += 1) {
        const size = w * (0.08 + i * 0.025);
        ctx.strokeRect(cx - size / 2, cy - size / 2, size, size);
      }
      ctx.beginPath();
      ctx.arc(cx, cy, w * 0.06 + Math.sin(time * 1.4) * w * 0.004, 0, Math.PI * 2);
      ctx.fillStyle = "rgba(139,92,246,.16)";
      ctx.fill();
      ctx.strokeStyle = "rgba(167,139,250,.6)";
      ctx.stroke();
      this.vignette(ctx, w, h);
      this.grain(ctx, w, h, time, 34);
    }

    drawScene(ctx, w, h, clip, progress, time) {
      const scene = clip.scene || "city";
      const palette = clip.palette || C.scenePalette(scene);
      const drawer = {
        city: this.drawCity,
        dunes: this.drawDunes,
        orbit: this.drawOrbit,
        ocean: this.drawOcean,
        forest: this.drawForest,
        studio: this.drawStudio,
        portrait: this.drawPortrait,
        anime: this.drawAnime
      }[scene] || this.drawCity;
      drawer.call(this, ctx, w, h, palette, progress, time);
      this.vignette(ctx, w, h);
      this.grain(ctx, w, h, time, 52);
    }

    drawCity(ctx, w, h, p, progress, time) {
      const bg = ctx.createLinearGradient(0, 0, 0, h);
      bg.addColorStop(0, p.bg);
      bg.addColorStop(0.42, p.deep);
      bg.addColorStop(0.68, p.mid);
      bg.addColorStop(1, "#05050a");
      ctx.fillStyle = bg;
      ctx.fillRect(0, 0, w, h);

      const drift = progress * 24 + time * 2.2;
      const sunX = w * 0.69 + Math.sin(time * 0.14) * w * 0.01;
      const sunY = h * 0.27;
      const sunR = Math.min(w, h) * 0.14;
      const sunGlow = ctx.createRadialGradient(sunX, sunY, 0, sunX, sunY, sunR * 2.8);
      sunGlow.addColorStop(0, rgba(p.warm, 0.6));
      sunGlow.addColorStop(0.25, rgba(p.accent, 0.32));
      sunGlow.addColorStop(1, rgba(p.accent, 0));
      ctx.fillStyle = sunGlow;
      ctx.fillRect(0, 0, w, h);
      const sun = ctx.createLinearGradient(sunX, sunY - sunR, sunX, sunY + sunR);
      sun.addColorStop(0, rgba(p.light, 0.92));
      sun.addColorStop(0.5, rgba(p.warm, 0.88));
      sun.addColorStop(1, rgba(p.accent, 0.76));
      ctx.beginPath();
      ctx.arc(sunX, sunY, sunR, 0, Math.PI * 2);
      ctx.fillStyle = sun;
      ctx.fill();

      // Two parallax skyline layers.
      this.citySkyline(ctx, w, h, h * 0.58, p, drift * 0.35, 15, 0.13, rgba(p.deep, 0.95), false);
      this.citySkyline(ctx, w, h, h * 0.67, p, drift, 13, 0.22, "#05050a", true);

      // Neon reflections on the road.
      const roadTop = h * 0.72;
      const road = ctx.createLinearGradient(0, roadTop, 0, h);
      road.addColorStop(0, "rgba(6,6,12,.55)");
      road.addColorStop(0.35, "rgba(7,6,15,.92)");
      road.addColorStop(1, "#05050a");
      ctx.fillStyle = road;
      ctx.fillRect(0, roadTop, w, h - roadTop);

      ctx.save();
      ctx.globalCompositeOperation = "screen";
      const reflection = ctx.createLinearGradient(w * 0.55, roadTop, w * 0.68, h);
      reflection.addColorStop(0, rgba(p.accent, 0.32));
      reflection.addColorStop(0.5, rgba(p.hot, 0.12));
      reflection.addColorStop(1, rgba(p.hot, 0));
      ctx.fillStyle = reflection;
      ctx.beginPath();
      ctx.moveTo(w * 0.57, roadTop);
      ctx.lineTo(w * 0.7, roadTop);
      ctx.lineTo(w * 0.94, h);
      ctx.lineTo(w * 0.38, h);
      ctx.closePath();
      ctx.fill();
      ctx.restore();

      // Perspective grid.
      ctx.strokeStyle = rgba(p.hot, 0.12);
      ctx.lineWidth = Math.max(1, w * 0.0014);
      const vanishX = w * 0.64;
      for (let i = -6; i <= 8; i += 1) {
        ctx.beginPath();
        ctx.moveTo(vanishX, roadTop);
        ctx.lineTo(w * 0.5 + i * w * 0.13, h);
        ctx.stroke();
      }
      for (let i = 1; i < 8; i += 1) {
        const t = i / 8;
        const y = roadTop + Math.pow(t, 1.7) * (h - roadTop);
        ctx.beginPath();
        ctx.moveTo(0, y);
        ctx.lineTo(w, y);
        ctx.stroke();
      }

      // Neon signage.
      const signColors = [p.hot, p.warm, p.accent, p.hot];
      for (let i = 0; i < 7; i += 1) {
        const x = ((i * 0.19 + progress * 0.02) % 1.1 - 0.05) * w;
        const y = h * (0.48 + C.hash(i + 3) * 0.17);
        const signW = w * (0.008 + C.hash(i + 8) * 0.015);
        const signH = h * (0.025 + C.hash(i + 13) * 0.07);
        ctx.fillStyle = rgba(signColors[i % signColors.length], 0.52 + Math.sin(time * 2 + i) * 0.12);
        ctx.fillRect(x, y, signW, signH);
        const glow = ctx.createLinearGradient(x - signW * 3, y, x + signW * 4, y);
        glow.addColorStop(0, rgba(signColors[i % signColors.length], 0));
        glow.addColorStop(0.5, rgba(signColors[i % signColors.length], 0.14));
        glow.addColorStop(1, rgba(signColors[i % signColors.length], 0));
        ctx.fillStyle = glow;
        ctx.fillRect(x - signW * 3, y, signW * 7, signH);
      }

      // Floating rain/light particles.
      ctx.save();
      ctx.globalCompositeOperation = "screen";
      for (let i = 0; i < 46; i += 1) {
        const x = ((C.hash(i * 2.3) * w + time * 8 * (0.3 + C.hash(i))) % (w + 40)) - 20;
        const y = ((C.hash(i * 4.7) * h + time * 42 * (0.25 + C.hash(i + 3))) % (h + 30)) - 15;
        const len = h * (0.006 + C.hash(i + 7) * 0.018);
        ctx.strokeStyle = rgba(i % 3 === 0 ? p.hot : p.light, 0.08 + C.hash(i + 5) * 0.2);
        ctx.lineWidth = Math.max(1, w * 0.0012);
        ctx.beginPath();
        ctx.moveTo(x, y);
        ctx.lineTo(x - w * 0.006, y + len);
        ctx.stroke();
      }
      ctx.restore();
    }

    citySkyline(ctx, w, h, baseY, palette, drift, count, maxHeightRatio, color, windows) {
      const buildingW = w / (count * 0.78);
      for (let i = 0; i < count + 2; i += 1) {
        const seed = i * 3.17 + 11;
        const x = ((i * buildingW + drift * (0.5 + C.hash(seed) * 0.3)) % (w + buildingW * 2)) - buildingW;
        const height = h * (0.04 + C.hash(seed + 1) * maxHeightRatio);
        const width = buildingW * (0.48 + C.hash(seed + 2) * 0.45);
        ctx.fillStyle = color;
        ctx.fillRect(x, baseY - height, width, height + h * 0.2);
        if (windows) {
          const cols = Math.max(2, Math.floor(width / (w * 0.018)));
          const rows = Math.max(3, Math.floor(height / (h * 0.022)));
          for (let col = 0; col < cols; col += 1) {
            for (let row = 0; row < rows; row += 1) {
              if (C.hash(seed + col * 9 + row * 17) > 0.73) {
                const lit = C.hash(seed + col * 4 + row * 3) > 0.5 ? palette.hot : palette.warm;
                ctx.fillStyle = rgba(lit, 0.22 + C.hash(seed + col + row) * 0.45);
                ctx.fillRect(
                  x + (col + 0.25) * (width / cols),
                  baseY - height + (row + 0.3) * (height / rows),
                  Math.max(1, width / cols * 0.36),
                  Math.max(1, height / rows * 0.28)
                );
              }
            }
          }
        }
      }
    }

    drawDunes(ctx, w, h, p, progress, time) {
      const sky = ctx.createLinearGradient(0, 0, 0, h);
      sky.addColorStop(0, p.deep);
      sky.addColorStop(0.38, p.mid);
      sky.addColorStop(0.68, p.accent);
      sky.addColorStop(1, p.warm);
      ctx.fillStyle = sky;
      ctx.fillRect(0, 0, w, h);

      const sunX = w * 0.63;
      const sunY = h * 0.37;
      const sunR = Math.min(w, h) * 0.095;
      const glow = ctx.createRadialGradient(sunX, sunY, 0, sunX, sunY, sunR * 3.6);
      glow.addColorStop(0, rgba(p.hot, 0.55));
      glow.addColorStop(0.4, rgba(p.accent, 0.18));
      glow.addColorStop(1, rgba(p.accent, 0));
      ctx.fillStyle = glow;
      ctx.fillRect(0, 0, w, h);
      ctx.beginPath();
      ctx.arc(sunX, sunY, sunR, 0, Math.PI * 2);
      ctx.fillStyle = rgba(p.light, 0.95);
      ctx.fill();

      // Layered dunes, each with its own parallax speed.
      const layers = [
        { y: 0.6, amp: 0.04, color: rgba(p.warm, 0.38), speed: 0.15 },
        { y: 0.67, amp: 0.06, color: rgba(p.accent, 0.72), speed: 0.28 },
        { y: 0.76, amp: 0.075, color: rgba(p.mid, 0.94), speed: 0.45 },
        { y: 0.86, amp: 0.08, color: "#190b12", speed: 0.62 }
      ];
      layers.forEach((layer, index) => {
        const drift = progress * w * 0.05 * layer.speed + time * 2 * layer.speed;
        ctx.beginPath();
        ctx.moveTo(0, h);
        for (let x = 0; x <= w + 10; x += w / 60) {
          const y = h * layer.y + Math.sin((x / w) * Math.PI * (2.1 + index * 0.3) + drift + index) * h * layer.amp;
          if (x === 0) ctx.lineTo(x, y);
          else ctx.lineTo(x, y);
        }
        ctx.lineTo(w, h);
        ctx.closePath();
        ctx.fillStyle = layer.color;
        ctx.fill();
        ctx.strokeStyle = rgba(p.light, index === 3 ? 0.02 : 0.12);
        ctx.lineWidth = Math.max(1, w * 0.0015);
        ctx.stroke();
      });

      // Dust motes and lens flare.
      ctx.save();
      ctx.globalCompositeOperation = "screen";
      for (let i = 0; i < 38; i += 1) {
        const x = ((C.hash(i * 3.7) * w + time * (4 + C.hash(i) * 9)) % (w + 20)) - 10;
        const y = h * (0.35 + C.hash(i * 5.1) * 0.55) + Math.sin(time * 0.6 + i) * h * 0.006;
        ctx.fillStyle = rgba(p.light, 0.06 + C.hash(i + 4) * 0.22);
        ctx.beginPath();
        ctx.arc(x, y, Math.max(0.8, w * (0.0008 + C.hash(i + 8) * 0.0025)), 0, Math.PI * 2);
        ctx.fill();
      }
      const flare = ctx.createLinearGradient(w * 0.2, h * 0.4, w * 0.95, h * 0.55);
      flare.addColorStop(0, rgba(p.hot, 0));
      flare.addColorStop(0.48, rgba(p.hot, 0.09));
      flare.addColorStop(0.55, rgba(p.light, 0.14));
      flare.addColorStop(0.62, rgba(p.hot, 0.06));
      flare.addColorStop(1, rgba(p.hot, 0));
      ctx.fillStyle = flare;
      ctx.fillRect(0, 0, w, h);
      ctx.restore();
    }

    drawOrbit(ctx, w, h, p, progress, time) {
      const bg = ctx.createRadialGradient(w * 0.52, h * 0.46, 0, w * 0.5, h * 0.5, Math.max(w, h) * 0.7);
      bg.addColorStop(0, p.deep);
      bg.addColorStop(0.55, p.bg);
      bg.addColorStop(1, "#010208");
      ctx.fillStyle = bg;
      ctx.fillRect(0, 0, w, h);

      // Nebula washes.
      const nebula = ctx.createRadialGradient(w * 0.28, h * 0.3, 0, w * 0.28, h * 0.3, w * 0.52);
      nebula.addColorStop(0, rgba(p.accent, 0.14));
      nebula.addColorStop(0.6, rgba(p.accent, 0.03));
      nebula.addColorStop(1, rgba(p.accent, 0));
      ctx.fillStyle = nebula;
      ctx.fillRect(0, 0, w, h);
      const nebula2 = ctx.createRadialGradient(w * 0.8, h * 0.72, 0, w * 0.8, h * 0.72, w * 0.46);
      nebula2.addColorStop(0, rgba(p.warm, 0.12));
      nebula2.addColorStop(1, rgba(p.warm, 0));
      ctx.fillStyle = nebula2;
      ctx.fillRect(0, 0, w, h);

      // Star field.
      for (let i = 0; i < 150; i += 1) {
        const x = (C.hash(i * 2.1) * w + progress * w * 0.015 * C.hash(i + 3)) % w;
        const y = (C.hash(i * 5.3) * h + progress * h * 0.008 * C.hash(i + 6)) % h;
        const radius = Math.max(0.6, w * (0.0007 + C.hash(i + 9) * 0.0022));
        const twinkle = 0.32 + Math.sin(time * 1.4 + i) * 0.22;
        ctx.fillStyle = rgba(i % 5 === 0 ? p.hot : p.light, twinkle);
        ctx.beginPath();
        ctx.arc(x, y, radius, 0, Math.PI * 2);
        ctx.fill();
      }

      const planetX = w * 0.56 + Math.sin(time * 0.18) * w * 0.008;
      const planetY = h * 0.53;
      const radius = Math.min(w, h) * 0.19;
      const planet = ctx.createRadialGradient(planetX - radius * 0.4, planetY - radius * 0.45, radius * 0.08, planetX, planetY, radius);
      planet.addColorStop(0, rgba(p.light, 0.96));
      planet.addColorStop(0.24, rgba(p.hot, 0.9));
      planet.addColorStop(0.55, rgba(p.accent, 0.75));
      planet.addColorStop(0.82, rgba(p.mid, 0.9));
      planet.addColorStop(1, "rgba(3,6,18,.98)");
      ctx.save();
      ctx.shadowColor = rgba(p.accent, 0.55);
      ctx.shadowBlur = w * 0.08;
      ctx.beginPath();
      ctx.arc(planetX, planetY, radius, 0, Math.PI * 2);
      ctx.fillStyle = planet;
      ctx.fill();
      ctx.restore();

      // Planet bands.
      ctx.save();
      ctx.beginPath();
      ctx.arc(planetX, planetY, radius, 0, Math.PI * 2);
      ctx.clip();
      ctx.globalAlpha = 0.16;
      for (let i = 0; i < 6; i += 1) {
        ctx.fillStyle = i % 2 ? p.accent : p.deep;
        ctx.beginPath();
        ctx.ellipse(planetX, planetY - radius * 0.35 + i * radius * 0.14, radius, radius * 0.06, -0.15, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();

      // Ring.
      ctx.save();
      ctx.translate(planetX, planetY);
      ctx.rotate(-0.34);
      ctx.strokeStyle = rgba(p.hot, 0.34);
      ctx.lineWidth = Math.max(2, w * 0.004);
      ctx.beginPath();
      ctx.ellipse(0, 0, radius * 1.55, radius * 0.36, 0, 0, Math.PI * 2);
      ctx.stroke();
      ctx.strokeStyle = rgba(p.light, 0.22);
      ctx.lineWidth = Math.max(1, w * 0.0015);
      ctx.beginPath();
      ctx.ellipse(0, 0, radius * 1.72, radius * 0.42, 0, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();

      // Orbiting shards.
      for (let i = 0; i < 4; i += 1) {
        const angle = time * (0.12 + i * 0.035) + i * 1.7;
        const orbitR = radius * (1.7 + i * 0.22);
        const x = planetX + Math.cos(angle) * orbitR;
        const y = planetY + Math.sin(angle) * orbitR * 0.42;
        ctx.fillStyle = rgba(i % 2 ? p.hot : p.light, 0.68);
        ctx.beginPath();
        ctx.arc(x, y, Math.max(1.2, w * (0.002 + i * 0.0008)), 0, Math.PI * 2);
        ctx.fill();
      }

      // Lens flare streak.
      const flare = ctx.createLinearGradient(0, h * 0.32, w, h * 0.38);
      flare.addColorStop(0, rgba(p.hot, 0));
      flare.addColorStop(0.48, rgba(p.hot, 0.1));
      flare.addColorStop(0.52, rgba(p.light, 0.2));
      flare.addColorStop(0.58, rgba(p.hot, 0.08));
      flare.addColorStop(1, rgba(p.hot, 0));
      ctx.fillStyle = flare;
      ctx.fillRect(0, h * 0.25, w, h * 0.2);
    }

    drawOcean(ctx, w, h, p, progress, time) {
      const sky = ctx.createLinearGradient(0, 0, 0, h);
      sky.addColorStop(0, p.bg);
      sky.addColorStop(0.45, p.deep);
      sky.addColorStop(0.62, p.mid);
      sky.addColorStop(1, "#02070b");
      ctx.fillStyle = sky;
      ctx.fillRect(0, 0, w, h);

      const moonX = w * 0.68;
      const moonY = h * 0.27;
      const moonR = Math.min(w, h) * 0.065;
      const glow = ctx.createRadialGradient(moonX, moonY, 0, moonX, moonY, moonR * 4);
      glow.addColorStop(0, rgba(p.hot, 0.38));
      glow.addColorStop(0.35, rgba(p.accent, 0.12));
      glow.addColorStop(1, rgba(p.accent, 0));
      ctx.fillStyle = glow;
      ctx.fillRect(0, 0, w, h);
      ctx.beginPath();
      ctx.arc(moonX, moonY, moonR, 0, Math.PI * 2);
      ctx.fillStyle = rgba(p.light, 0.9);
      ctx.fill();

      // Distant cliffs.
      ctx.fillStyle = "rgba(2,8,12,.9)";
      ctx.beginPath();
      ctx.moveTo(0, h * 0.6);
      ctx.lineTo(w * 0.12, h * 0.48);
      ctx.lineTo(w * 0.22, h * 0.54);
      ctx.lineTo(w * 0.3, h * 0.45);
      ctx.lineTo(w * 0.38, h * 0.6);
      ctx.lineTo(0, h * 0.6);
      ctx.fill();

      // Ocean.
      const sea = ctx.createLinearGradient(0, h * 0.58, 0, h);
      sea.addColorStop(0, rgba(p.mid, 0.96));
      sea.addColorStop(0.45, rgba(p.deep, 0.98));
      sea.addColorStop(1, "#020609");
      ctx.fillStyle = sea;
      ctx.fillRect(0, h * 0.6, w, h * 0.4);

      // Moon reflection.
      const reflection = ctx.createLinearGradient(0, h * 0.6, 0, h);
      reflection.addColorStop(0, rgba(p.hot, 0.32));
      reflection.addColorStop(0.5, rgba(p.accent, 0.09));
      reflection.addColorStop(1, rgba(p.accent, 0));
      ctx.fillStyle = reflection;
      ctx.beginPath();
      ctx.moveTo(moonX - w * 0.02, h * 0.6);
      ctx.lineTo(moonX + w * 0.02, h * 0.6);
      ctx.lineTo(moonX + w * 0.09, h);
      ctx.lineTo(moonX - w * 0.09, h);
      ctx.closePath();
      ctx.fill();

      // Waves.
      for (let layer = 0; layer < 6; layer += 1) {
        const yBase = h * (0.63 + layer * 0.058);
        const amplitude = h * (0.006 + layer * 0.0025);
        ctx.beginPath();
        for (let x = 0; x <= w + 8; x += w / 54) {
          const y = yBase + Math.sin((x / w) * Math.PI * (3 + layer) + time * (0.7 + layer * 0.2) + layer) * amplitude;
          if (x === 0) ctx.moveTo(x, y);
          else ctx.lineTo(x, y);
        }
        ctx.strokeStyle = rgba(layer % 2 ? p.hot : p.light, 0.06 + layer * 0.018);
        ctx.lineWidth = Math.max(1, w * (0.0012 + layer * 0.0005));
        ctx.stroke();
      }

      // Mist.
      const mist = ctx.createLinearGradient(0, h * 0.52, 0, h * 0.68);
      mist.addColorStop(0, rgba(p.light, 0));
      mist.addColorStop(0.5, rgba(p.light, 0.06));
      mist.addColorStop(1, rgba(p.light, 0));
      ctx.fillStyle = mist;
      ctx.fillRect(0, h * 0.52, w, h * 0.16);
    }

    drawForest(ctx, w, h, p, progress, time) {
      const bg = ctx.createLinearGradient(0, 0, 0, h);
      bg.addColorStop(0, p.bg);
      bg.addColorStop(0.5, p.deep);
      bg.addColorStop(1, "#020907");
      ctx.fillStyle = bg;
      ctx.fillRect(0, 0, w, h);

      const lightX = w * 0.68;
      const lightY = h * 0.1;
      const glow = ctx.createRadialGradient(lightX, lightY, 0, lightX, lightY, w * 0.65);
      glow.addColorStop(0, rgba(p.hot, 0.24));
      glow.addColorStop(0.4, rgba(p.accent, 0.08));
      glow.addColorStop(1, rgba(p.accent, 0));
      ctx.fillStyle = glow;
      ctx.fillRect(0, 0, w, h);

      // God rays.
      ctx.save();
      ctx.globalCompositeOperation = "screen";
      for (let i = 0; i < 5; i += 1) {
        const angle = -0.45 + i * 0.12;
        ctx.fillStyle = rgba(p.hot, 0.018 + i * 0.005);
        ctx.beginPath();
        ctx.moveTo(lightX, lightY);
        ctx.lineTo(lightX + Math.cos(angle) * w * 1.5, lightY + Math.sin(angle) * h * 1.2);
        ctx.lineTo(lightX + Math.cos(angle + 0.14) * w * 1.5, lightY + Math.sin(angle + 0.14) * h * 1.2);
        ctx.closePath();
        ctx.fill();
      }
      ctx.restore();

      // Distant trunks.
      const drawTrunk = (x, width, color, heightRatio) => {
        const top = h * (1 - heightRatio);
        ctx.fillStyle = color;
        ctx.fillRect(x, top, width, h - top);
        ctx.beginPath();
        ctx.moveTo(x + width * 0.2, top + h * 0.05);
        ctx.lineTo(x - width * 1.8, top + h * 0.16);
        ctx.lineTo(x + width * 0.5, top + h * 0.1);
        ctx.fill();
      };
      for (let i = 0; i < 11; i += 1) {
        const x = (C.hash(i * 2.7) * w + progress * w * 0.018 * (i % 2 ? 1 : 0.4)) % w;
        drawTrunk(x, w * (0.006 + C.hash(i + 5) * 0.018), "rgba(2,12,9,.62)", 0.6 + C.hash(i + 2) * 0.3);
      }

      // Mist bands.
      for (let i = 0; i < 4; i += 1) {
        const y = h * (0.46 + i * 0.1);
        const mist = ctx.createLinearGradient(0, y, 0, y + h * 0.12);
        mist.addColorStop(0, rgba(p.accent, 0));
        mist.addColorStop(0.5, rgba(p.accent, 0.045));
        mist.addColorStop(1, rgba(p.accent, 0));
        ctx.fillStyle = mist;
        ctx.fillRect(0, y, w, h * 0.12);
      }

      // Foreground ferns.
      for (let i = 0; i < 18; i += 1) {
        const x = C.hash(i * 3.1) * w;
        const y = h * (0.9 + C.hash(i + 4) * 0.1);
        ctx.strokeStyle = rgba(p.accent, 0.08 + C.hash(i) * 0.08);
        ctx.lineWidth = Math.max(1, w * 0.0015);
        ctx.beginPath();
        ctx.moveTo(x, y);
        ctx.quadraticCurveTo(x - w * 0.04, y - h * 0.08, x - w * 0.08, y - h * 0.14);
        ctx.stroke();
      }

      // Fireflies.
      for (let i = 0; i < 30; i += 1) {
        const x = (C.hash(i * 4.1) * w + Math.sin(time * 0.5 + i) * w * 0.012) % w;
        const y = h * (0.35 + C.hash(i * 2.2) * 0.6) + Math.cos(time * 0.6 + i) * h * 0.01;
        const pulse = 0.2 + (Math.sin(time * 2.4 + i) * 0.5 + 0.5) * 0.7;
        const g = ctx.createRadialGradient(x, y, 0, x, y, w * 0.012);
        g.addColorStop(0, rgba(p.hot, 0.8 * pulse));
        g.addColorStop(1, rgba(p.hot, 0));
        ctx.fillStyle = g;
        ctx.fillRect(x - w * 0.012, y - w * 0.012, w * 0.024, w * 0.024);
      }
    }

    drawStudio(ctx, w, h, p, progress, time) {
      ctx.fillStyle = p.bg;
      ctx.fillRect(0, 0, w, h);
      const spot = ctx.createRadialGradient(w * 0.5, h * 0.34, 0, w * 0.5, h * 0.4, w * 0.68);
      spot.addColorStop(0, rgba(p.accent, 0.24));
      spot.addColorStop(0.32, rgba(p.accent, 0.08));
      spot.addColorStop(1, "rgba(0,0,0,0)");
      ctx.fillStyle = spot;
      ctx.fillRect(0, 0, w, h);

      // Floor.
      const floor = ctx.createLinearGradient(0, h * 0.66, 0, h);
      floor.addColorStop(0, "rgba(18,18,26,.4)");
      floor.addColorStop(1, "#040407");
      ctx.fillStyle = floor;
      ctx.fillRect(0, h * 0.66, w, h * 0.34);

      // Chrome ring.
      ctx.save();
      ctx.translate(w * 0.5, h * 0.54);
      ctx.rotate(Math.sin(time * 0.2) * 0.08);
      const ring = ctx.createLinearGradient(-w * 0.3, -h * 0.2, w * 0.3, h * 0.2);
      ring.addColorStop(0, rgba(p.hot, 0.85));
      ring.addColorStop(0.28, rgba(p.light, 0.8));
      ring.addColorStop(0.5, rgba(p.accent, 0.55));
      ring.addColorStop(0.72, rgba(p.light, 0.82));
      ring.addColorStop(1, rgba(p.warm, 0.7));
      ctx.strokeStyle = ring;
      ctx.lineWidth = Math.min(w, h) * 0.035;
      ctx.beginPath();
      ctx.ellipse(0, 0, w * 0.29, h * 0.2, -0.18, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();

      // Spheres.
      const spheres = [
        { x: 0.36, y: 0.49, r: 0.115, c1: p.light, c2: p.accent },
        { x: 0.63, y: 0.57, r: 0.082, c1: p.hot, c2: p.mid },
        { x: 0.55, y: 0.38, r: 0.055, c1: p.warm, c2: p.deep }
      ];
      spheres.forEach((sphere, index) => {
        const cx = w * sphere.x + Math.sin(time * 0.35 + index) * w * 0.006;
        const cy = h * sphere.y + Math.cos(time * 0.3 + index) * h * 0.004;
        const radius = Math.min(w, h) * sphere.r;
        const g = ctx.createRadialGradient(cx - radius * 0.4, cy - radius * 0.45, radius * 0.05, cx, cy, radius);
        g.addColorStop(0, rgba(sphere.c1, 0.95));
        g.addColorStop(0.18, rgba(sphere.c1, 0.55));
        g.addColorStop(0.5, rgba(sphere.c2, 0.35));
        g.addColorStop(0.86, "rgba(8,8,14,.92)");
        g.addColorStop(1, "rgba(2,2,4,.98)");
        ctx.save();
        ctx.shadowColor = rgba(sphere.c2, 0.35);
        ctx.shadowBlur = radius * 0.5;
        ctx.beginPath();
        ctx.arc(cx, cy, radius, 0, Math.PI * 2);
        ctx.fillStyle = g;
        ctx.fill();
        ctx.restore();
        // Rim highlight.
        ctx.strokeStyle = rgba(p.light, 0.28);
        ctx.lineWidth = Math.max(1, w * 0.0018);
        ctx.beginPath();
        ctx.arc(cx, cy, radius * 0.98, Math.PI * 1.05, Math.PI * 1.55);
        ctx.stroke();
      });

      // Reflective floor line.
      ctx.strokeStyle = rgba(p.hot, 0.12);
      ctx.lineWidth = Math.max(1, w * 0.0012);
      for (let i = 0; i < 9; i += 1) {
        ctx.beginPath();
        ctx.moveTo(w * (0.08 + i * 0.11), h * 0.76);
        ctx.lineTo(w * (0.12 + i * 0.1), h);
        ctx.stroke();
      }
    }

    drawPortrait(ctx, w, h, p, progress, time) {
      const bg = ctx.createLinearGradient(0, 0, 0, h);
      bg.addColorStop(0, p.bg);
      bg.addColorStop(0.55, p.deep);
      bg.addColorStop(1, "#08050c");
      ctx.fillStyle = bg;
      ctx.fillRect(0, 0, w, h);

      // Bokeh practicals.
      const bokeh = [
        { x: 0.18, y: 0.22, r: 0.1, c: p.accent },
        { x: 0.82, y: 0.16, r: 0.08, c: p.hot },
        { x: 0.76, y: 0.35, r: 0.06, c: p.warm },
        { x: 0.12, y: 0.44, r: 0.05, c: p.hot }
      ];
      bokeh.forEach((b, index) => {
        const x = w * b.x + Math.sin(time * 0.4 + index) * w * 0.005;
        const y = h * b.y + Math.cos(time * 0.35 + index) * h * 0.004;
        const radius = Math.min(w, h) * b.r;
        const g = ctx.createRadialGradient(x, y, 0, x, y, radius);
        g.addColorStop(0, rgba(b.c, 0.24));
        g.addColorStop(0.65, rgba(b.c, 0.08));
        g.addColorStop(1, rgba(b.c, 0));
        ctx.fillStyle = g;
        ctx.fillRect(x - radius, y - radius, radius * 2, radius * 2);
      });

      // Soft backdrop wash.
      const wash = ctx.createRadialGradient(w * 0.5, h * 0.4, 0, w * 0.5, h * 0.5, w * 0.65);
      wash.addColorStop(0, rgba(p.mid, 0.38));
      wash.addColorStop(1, rgba(p.mid, 0));
      ctx.fillStyle = wash;
      ctx.fillRect(0, 0, w, h);

      // Shoulders.
      const shoulderY = h * 0.76;
      const shoulder = ctx.createLinearGradient(0, shoulderY - h * 0.1, 0, h);
      shoulder.addColorStop(0, "#1b1123");
      shoulder.addColorStop(1, "#0b0710");
      ctx.fillStyle = shoulder;
      ctx.beginPath();
      ctx.moveTo(w * 0.08, h);
      ctx.bezierCurveTo(w * 0.16, shoulderY, w * 0.32, shoulderY - h * 0.05, w * 0.5, shoulderY - h * 0.06);
      ctx.bezierCurveTo(w * 0.68, shoulderY - h * 0.05, w * 0.84, shoulderY, w * 0.92, h);
      ctx.closePath();
      ctx.fill();

      // Neck.
      ctx.fillStyle = "#2a1a25";
      ctx.beginPath();
      ctx.roundRect?.(w * 0.44, h * 0.61, w * 0.12, h * 0.15, w * 0.04);
      if (!ctx.roundRect) ctx.rect(w * 0.44, h * 0.61, w * 0.12, h * 0.15);
      ctx.fill();

      // Head + hair silhouette.
      const headX = w * 0.5 + Math.sin(time * 0.5) * w * 0.002;
      const headY = h * 0.44;
      const headR = Math.min(w, h) * 0.13;
      ctx.fillStyle = "#2b1a26";
      ctx.beginPath();
      ctx.ellipse(headX, headY, headR * 0.82, headR, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = "#120c16";
      ctx.beginPath();
      ctx.ellipse(headX, headY - headR * 0.18, headR * 0.98, headR * 1.06, 0, Math.PI, Math.PI * 2);
      ctx.fill();
      ctx.beginPath();
      ctx.ellipse(headX - headR * 0.65, headY + headR * 0.18, headR * 0.3, headR * 0.65, 0.1, 0, Math.PI * 2);
      ctx.fill();
      ctx.beginPath();
      ctx.ellipse(headX + headR * 0.65, headY + headR * 0.18, headR * 0.3, headR * 0.65, -0.1, 0, Math.PI * 2);
      ctx.fill();

      // Rim light.
      ctx.strokeStyle = rgba(p.hot, 0.62);
      ctx.lineWidth = Math.max(2, w * 0.005);
      ctx.beginPath();
      ctx.arc(headX, headY, headR * 0.98, Math.PI * 1.12, Math.PI * 1.72);
      ctx.stroke();
      ctx.strokeStyle = rgba(p.accent, 0.38);
      ctx.lineWidth = Math.max(2, w * 0.004);
      ctx.beginPath();
      ctx.moveTo(w * 0.17, h);
      ctx.bezierCurveTo(w * 0.21, shoulderY + h * 0.02, w * 0.3, shoulderY - h * 0.03, w * 0.39, shoulderY - h * 0.04);
      ctx.stroke();

      // Mic.
      ctx.fillStyle = "rgba(8,7,10,.95)";
      ctx.fillRect(w * 0.2, h * 0.72, w * 0.012, h * 0.22);
      ctx.beginPath();
      ctx.ellipse(w * 0.206, h * 0.705, w * 0.035, w * 0.045, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = rgba(p.hot, 0.28);
      ctx.lineWidth = Math.max(1, w * 0.0015);
      ctx.stroke();

      // Soft foreground vignette/haze.
      const haze = ctx.createLinearGradient(0, h * 0.6, 0, h);
      haze.addColorStop(0, "rgba(0,0,0,0)");
      haze.addColorStop(1, "rgba(0,0,0,.4)");
      ctx.fillStyle = haze;
      ctx.fillRect(0, 0, w, h);
    }

    drawAnime(ctx, w, h, p, progress, time) {
      const sky = ctx.createLinearGradient(0, 0, 0, h);
      sky.addColorStop(0, p.deep);
      sky.addColorStop(0.42, p.mid);
      sky.addColorStop(0.72, p.accent);
      sky.addColorStop(1, "#f7a8c8");
      ctx.fillStyle = sky;
      ctx.fillRect(0, 0, w, h);

      const sunX = w * 0.58;
      const sunY = h * 0.4;
      const sunR = Math.min(w, h) * 0.11;
      const glow = ctx.createRadialGradient(sunX, sunY, 0, sunX, sunY, sunR * 3);
      glow.addColorStop(0, rgba(p.warm, 0.6));
      glow.addColorStop(0.35, rgba(p.warm, 0.16));
      glow.addColorStop(1, rgba(p.warm, 0));
      ctx.fillStyle = glow;
      ctx.fillRect(0, 0, w, h);
      ctx.beginPath();
      ctx.arc(sunX, sunY, sunR, 0, Math.PI * 2);
      ctx.fillStyle = rgba(p.light, 0.92);
      ctx.fill();

      // Cloud bands.
      const drawCloud = (x, y, scale, alpha) => {
        ctx.save();
        ctx.translate(x, y);
        ctx.scale(scale, scale);
        ctx.fillStyle = rgba(p.light, alpha);
        ctx.beginPath();
        ctx.ellipse(0, 0, w * 0.15, h * 0.025, 0, 0, Math.PI * 2);
        ctx.ellipse(-w * 0.06, -h * 0.012, w * 0.08, h * 0.018, 0, 0, Math.PI * 2);
        ctx.ellipse(w * 0.07, -h * 0.008, w * 0.09, h * 0.016, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      };
      for (let i = 0; i < 5; i += 1) {
        const x = ((C.hash(i * 2.4) * w + progress * w * 0.1 + time * (3 + i)) % (w + w * 0.4)) - w * 0.2;
        const y = h * (0.2 + i * 0.09);
        drawCloud(x, y, 0.8 + C.hash(i) * 0.8, 0.12 + C.hash(i + 2) * 0.18);
      }

      // City silhouette.
      ctx.fillStyle = "rgba(9,12,32,.72)";
      for (let i = 0; i < 20; i += 1) {
        const x = (i / 20) * w;
        const height = h * (0.03 + C.hash(i + 2) * 0.11);
        ctx.fillRect(x, h * 0.8 - height, w * 0.07, height);
      }
      ctx.fillStyle = "rgba(5,7,20,.95)";
      ctx.fillRect(0, h * 0.81, w, h * 0.19);

      // Petals.
      ctx.save();
      ctx.globalCompositeOperation = "screen";
      for (let i = 0; i < 42; i += 1) {
        const x = ((C.hash(i * 3.1) * w + time * (10 + C.hash(i) * 20)) % (w + 30)) - 15;
        const y = ((C.hash(i * 5.7) * h + time * (16 + C.hash(i + 2) * 24)) % (h + 20)) - 10;
        const size = w * (0.003 + C.hash(i + 4) * 0.006);
        ctx.save();
        ctx.translate(x, y);
        ctx.rotate(time * 0.8 + i);
        ctx.fillStyle = rgba(i % 3 === 0 ? p.hot : p.light, 0.28 + C.hash(i) * 0.38);
        ctx.beginPath();
        ctx.ellipse(0, 0, size, size * 0.48, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      }
      ctx.restore();
    }

    vignette(ctx, w, h) {
      const vignette = ctx.createRadialGradient(w / 2, h / 2, Math.min(w, h) * 0.18, w / 2, h / 2, Math.max(w, h) * 0.72);
      vignette.addColorStop(0, "rgba(0,0,0,0)");
      vignette.addColorStop(0.72, "rgba(0,0,0,.08)");
      vignette.addColorStop(1, "rgba(0,0,0,.52)");
      ctx.fillStyle = vignette;
      ctx.fillRect(0, 0, w, h);
      const top = ctx.createLinearGradient(0, 0, 0, h * 0.2);
      top.addColorStop(0, "rgba(0,0,0,.18)");
      top.addColorStop(1, "rgba(0,0,0,0)");
      ctx.fillStyle = top;
      ctx.fillRect(0, 0, w, h * 0.2);
    }

    grain(ctx, w, h, time, count) {
      ctx.save();
      ctx.globalAlpha = 0.14;
      for (let i = 0; i < count; i += 1) {
        const seed = i * 7.13 + Math.floor(time * 5) * 1.7;
        const x = C.hash(seed) * w;
        const y = C.hash(seed + 9.1) * h;
        const size = Math.max(0.5, w * 0.0012);
        ctx.fillStyle = i % 3 === 0 ? "rgba(255,255,255,.45)" : "rgba(0,0,0,.5)";
        ctx.fillRect(x, y, size, size);
      }
      ctx.restore();
    }
  }

  C.PreviewCanvas = PreviewCanvas;
})();
