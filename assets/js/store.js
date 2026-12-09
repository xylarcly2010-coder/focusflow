/* ==========================================================================
   Cutline Studio — centralized project + playback store
   --------------------------------------------------------------------------
   All timeline mutations go through this store so Undo/Redo, the preview,
   inspector and timeline stay in sync. UI-only state lives alongside the
   project but is not part of the undo history.
   ========================================================================== */

(function () {
  "use strict";

  const C = window.Cutline;

  class Store {
    constructor() {
      const project = C.createSampleProject();
      this.state = {
        project,
        ui: {
          activeTab: "ai",
          selection: { type: "clip", id: "clip-neon" },
          currentTime: 1.15,
          playing: false,
          previewZoom: 1,
          timelineZoom: 72,
          generationStyle: "cinematic",
          generationAspect: project.aspect,
          generationDuration: 5,
          generation: null,
          transcription: null,
          detection: null,
          mediaFilter: "all",
          mediaSearch: "",
          masterVolume: 72,
          muted: false,
          inspectorOpen: true,
          export: {
            open: false,
            status: "idle",
            progress: 0,
            stage: "",
            detail: "",
            options: { resolution: project.resolution, fps: project.fps, format: "MP4" },
            result: null
          }
        }
      };

      this.history = [];
      this.future = [];
      this.listeners = new Set();
      this._raf = null;
      this._lastTick = 0;
      this._historyLimit = 60;
    }

    /* ---------------------------------------------------------------- state */

    subscribe(listener) {
      this.listeners.add(listener);
      return () => this.listeners.delete(listener);
    }

    emit(kind = "ui", detail = {}) {
      this.listeners.forEach((listener) => {
        try {
          listener(this.state, kind, detail);
        } catch (error) {
          console.error("[Cutline] subscriber error", error);
        }
      });
    }

    get duration() {
      const project = this.state.project;
      const ends = [
        project.duration || 0,
        ...project.clips.map((clip) => clip.start + clip.duration),
        ...project.captions.map((caption) => caption.end),
        ...project.audio.map((track) => track.start + track.duration)
      ];
      return Math.max(8, ...ends);
    }

    get clipEnd() {
      const project = this.state.project;
      return project.clips.reduce((max, clip) => Math.max(max, clip.start + clip.duration), 0);
    }

    get selected() {
      const { selection, project } = this.state;
      if (!selection) return null;
      const pool =
        selection.type === "clip" ? project.clips :
        selection.type === "caption" ? project.captions :
        selection.type === "audio" ? project.audio : [];
      const item = pool.find((entry) => entry.id === selection.id);
      return item ? { type: selection.type, item } : null;
    }

    get activeClip() {
      return this.activeClipAt(this.state.ui.currentTime);
    }

    activeClipAt(time) {
      const t = Number(time) || 0;
      return this.state.project.clips.find(
        (clip) => t >= clip.start && t < clip.start + clip.duration
      ) || null;
    }

    activeCaptionsAt(time) {
      const t = Number(time) || 0;
      return this.state.project.captions
        .filter((caption) => t >= caption.start && t < caption.end)
        .sort((a, b) => (a.kind === "title" ? -1 : 1) - (b.kind === "title" ? -1 : 1));
    }

    get activeCaptions() {
      return this.activeCaptionsAt(this.state.ui.currentTime);
    }

    get activeCaption() {
      return this.activeCaptions.find((caption) => caption.kind !== "title") || null;
    }

    get activeAudio() {
      const t = this.state.ui.currentTime;
      return this.state.project.audio.find(
        (track) => t >= track.start && t < track.start + track.duration
      ) || null;
    }

    /* -------------------------------------------------------------- history */

    _record() {
      this.history.push(C.clone(this.state.project));
      if (this.history.length > this._historyLimit) this.history.shift();
      this.future = [];
    }

    canUndo() {
      return this.history.length > 0;
    }

    canRedo() {
      return this.future.length > 0;
    }

    undo() {
      if (!this.history.length) return false;
      this.future.push(C.clone(this.state.project));
      this.state.project = this.history.pop();
      this._validateSelection();
      this.state.ui.currentTime = Math.min(this.state.ui.currentTime, this.duration);
      this.emit("project", { source: "undo" });
      return true;
    }

    redo() {
      if (!this.future.length) return false;
      this.history.push(C.clone(this.state.project));
      this.state.project = this.future.pop();
      this._validateSelection();
      this.state.ui.currentTime = Math.min(this.state.ui.currentTime, this.duration);
      this.emit("project", { source: "redo" });
      return true;
    }

    _validateSelection() {
      const selection = this.state.ui.selection;
      if (!selection) return;
      const project = this.state.project;
      const pool =
        selection.type === "clip" ? project.clips :
        selection.type === "caption" ? project.captions :
        selection.type === "audio" ? project.audio : [];
      if (!pool.some((item) => item.id === selection.id)) {
        this.state.ui.selection = null;
      }
    }

    /* ---------------------------------------------------------------- UI ops */

    setTab(tab) {
      if (this.state.ui.activeTab === tab) return;
      this.state.ui.activeTab = tab;
      this.emit("ui", { source: "tab" });
    }

    updateUI(patch, kind = "ui", detail = {}) {
      Object.assign(this.state.ui, patch);
      this.emit(kind, detail);
    }

    select(type, id, { openInspector = false } = {}) {
      this.state.ui.selection = type ? { type, id } : null;
      if (openInspector) this.state.ui.inspectorOpen = true;
      this.emit("selection", { source: "select" });
    }

    setInspector(open) {
      this.state.ui.inspectorOpen = Boolean(open);
      this.emit("ui", { source: "inspector" });
    }

    setPreviewZoom(zoom) {
      this.state.ui.previewZoom = C.clamp(Number(zoom) || 1, 0.5, 2);
      this.emit("ui", { source: "preview-zoom" });
    }

    setTimelineZoom(zoom) {
      this.state.ui.timelineZoom = C.clamp(Number(zoom) || 72, 30, 180);
      this.emit("ui", { source: "timeline-zoom" });
    }

    setVolume(value) {
      this.state.ui.masterVolume = C.clamp(Number(value), 0, 100);
      if (this.state.ui.masterVolume > 0) this.state.ui.muted = false;
      this.emit("ui", { source: "volume" });
    }

    toggleMute() {
      this.state.ui.muted = !this.state.ui.muted;
      this.emit("ui", { source: "mute" });
    }

    /* ----------------------------------------------------------- playback ops */

    seek(time) {
      this.state.ui.currentTime = C.clamp(Number(time) || 0, 0, this.duration);
      this.emit("time", { source: "seek" });
    }

    togglePlay() {
      if (this.state.ui.playing) this.pause();
      else this.play();
    }

    play() {
      if (this.state.ui.playing) return;
      if (this.state.ui.currentTime >= this.duration - 0.04) this.state.ui.currentTime = 0;
      this.state.ui.playing = true;
      this._lastTick = performance.now();
      this.emit("play", { playing: true });
      this._raf = requestAnimationFrame((now) => this._tick(now));
    }

    pause() {
      this.state.ui.playing = false;
      if (this._raf) cancelAnimationFrame(this._raf);
      this._raf = null;
      this.emit("play", { playing: false });
    }

    _tick(now) {
      if (!this.state.ui.playing) return;
      const delta = Math.min(0.12, (now - this._lastTick) / 1000);
      this._lastTick = now;
      const next = this.state.ui.currentTime + delta;
      if (next >= this.duration) {
        this.state.ui.currentTime = this.duration;
        this.state.ui.playing = false;
        this._raf = null;
        this.emit("time", { source: "playback" });
        this.emit("play", { playing: false });
        return;
      }
      this.state.ui.currentTime = next;
      this.emit("time", { source: "playback" });
      this._raf = requestAnimationFrame((tickNow) => this._tick(tickNow));
    }

    /* ------------------------------------------------------------ project ops */

    updateProject(mutator, { history = true, source = "edit" } = {}) {
      if (history) this._record();
      mutator(this.state.project);
      this.state.project.duration = Math.max(
        this.state.project.duration || 0,
        this.clipEnd,
        ...this.state.project.audio.map((track) => track.start + track.duration),
        ...this.state.project.captions.map((caption) => caption.end)
      );
      this.state.ui.currentTime = Math.min(this.state.ui.currentTime, this.duration);
      this.emit("project", { source });
    }

    setAspect(aspect) {
      if (!["9:16", "16:9", "1:1"].includes(aspect)) return;
      this.updateProject((project) => {
        project.aspect = aspect;
      }, { source: "aspect" });
      this.state.ui.generationAspect = aspect;
      this.emit("ui", { source: "aspect" });
      C.toast(`Canvas switched to ${aspect}`);
    }

    setTitle(title) {
      this.updateProject((project) => {
        project.title = title;
      }, { history: false, source: "title" });
    }

    setCaptionStyle(style) {
      this.updateProject((project) => {
        project.captionStyle = style;
      }, { source: "caption-style" });
    }

    toggleCaptions(enabled) {
      this.updateProject((project) => {
        project.captionsEnabled = enabled;
      }, { source: "captions-toggle" });
    }

    /* ---------------------------------------------------------------- media */

    addMediaToTimeline(mediaId, { at = null } = {}) {
      const project = this.state.project;
      const media = project.media.find((item) => item.id === mediaId) ||
        C.AUDIO_LIBRARY.find((item) => item.id === mediaId);
      if (!media) return null;

      if (media.type === "Audio") {
        const start = at ?? project.audio.reduce((max, track) => Math.max(max, track.start + track.duration), 0);
        const track = {
          id: C.uid("audio"),
          name: media.name,
          mood: media.mood,
          start,
          duration: media.duration,
          volume: 0.6,
          bpm: media.bpm,
          color: media.color || "#22d3ee",
          seed: Math.floor(Math.random() * 100)
        };
        this.state.ui.selection = { type: "audio", id: track.id };
        this.updateProject((next) => {
          next.audio.push(track);
          next.duration = Math.max(next.duration, start + track.duration + 1);
        }, { source: "add-audio" });
        C.toast(`“${media.name}” added to the audio track`, { type: "success" });
        return track;
      }

      const start = at ?? this.clipEnd;
      const clip = C.mediaToClip(media, start);
      clip.generated = media.type === "AI";
      this.state.ui.selection = { type: "clip", id: clip.id };
      this.updateProject((next) => {
        next.clips.push(clip);
        next.duration = Math.max(next.duration, start + clip.duration + 1);
      }, { source: "add-media" });
      C.toast(`“${media.name}” added to the timeline`, { type: "success" });
      return clip;
    }

    addGeneratedAsset(asset) {
      const media = asset.media || {};
      const segments = Array.isArray(media.segments) && media.segments.length
        ? media.segments
        : null;
      const captions = Array.isArray(media.captions) ? media.captions : [];
      const audioUrl = media.audioUrl || null;
      const audioDuration = media.audioDuration || media.duration || 5;
      const firstId = C.uid("clip");

      const clips = segments
        ? segments.map((segment, index) => {
            const start = Number(segment.startTime) || 0;
            const duration = Math.max(0.4, Number(segment.duration) || 1);
            const source = segment.src || segment.videoUrl || media.videoUrl || media.src;
            return {
              ...C.clone(asset.clip),
              id: index === 0 ? firstId : C.uid("clip"),
              name: `${media.name || "AI Clip"} · Scene ${index + 1}`,
              src: source,
              videoUrl: source,
              startTime: start,
              start,
              duration,
              sourceDuration: duration,
              trimStart: 0,
              trimEnd: duration,
              generated: true,
              animation: "fade"
            };
          })
        : (() => {
            const start = this.clipEnd;
            const source = (asset.clip && (asset.clip.src || asset.clip.videoUrl)) ||
              media.src || media.videoUrl || null;
            return [{
              ...C.clone(asset.clip),
              id: firstId,
              start,
              startTime: start,
              src: source,
              videoUrl: source,
              generated: true
            }];
          })();

      const timedCaptions = captions
        .filter((caption) => caption && caption.text)
        .map((caption) => ({
          id: caption.id || C.uid("cap"),
          start: Number(caption.start) || 0,
          end: Number(caption.end) || 1,
          text: caption.text,
          kind: "caption",
          animation: caption.animation || "pop"
        }));

      this.state.ui.selection = { type: "clip", id: firstId };
      this.state.ui.activeTab = "ai";
      this.state.ui.currentTime = 0;

      this.updateProject((project) => {
        project.media.unshift(media);
        project.clips.push(...clips);
        if (timedCaptions.length) {
          const overlays = project.captions.filter((caption) => caption.kind === "title");
          project.captions = [...overlays, ...timedCaptions];
        }
        if (audioUrl) {
          project.audio = project.audio.filter((track) => track.name !== "AI Narration");
          project.audio.push({
            id: C.uid("audio"),
            name: "AI Narration",
            mood: "Voiceover",
            start: 0,
            duration: audioDuration,
            volume: 1,
            bpm: 0,
            color: "#a78bfa",
            seed: 11,
            src: audioUrl,
            audioUrl
          });
        }
        project.duration = Math.max(
          project.duration,
          audioDuration,
          ...clips.map((clip) => clip.start + clip.duration)
        );
      }, { source: "generate" });
      C.toast(`AI video added with ${clips.length} synced scene${clips.length === 1 ? "" : "s"}`, { type: "success" });
      return clips[0];
    }

    /* ---------------------------------------------------------------- clips */

    updateClip(id, patch, { source = "inspector", history = true } = {}) {
      this.updateProject((project) => {
        const clip = project.clips.find((item) => item.id === id);
        if (!clip) return;
        Object.assign(clip, patch);
        if (patch.transform) {
          clip.transform = { ...clip.transform, ...patch.transform };
        }
        if (patch.speed !== undefined) {
          clip.speed = C.clamp(Number(patch.speed) || 1, 0.5, 2);
          clip.duration = Math.max(0.3, (clip.trimEnd - clip.trimStart) / clip.speed);
        }
        if (patch.trimStart !== undefined || patch.trimEnd !== undefined) {
          const trimStart = C.clamp(clip.trimStart, 0, clip.sourceDuration - 0.3);
          const trimEnd = C.clamp(clip.trimEnd, trimStart + 0.3, clip.sourceDuration);
          clip.trimStart = trimStart;
          clip.trimEnd = trimEnd;
          clip.duration = Math.max(0.3, (trimEnd - trimStart) / (clip.speed || 1));
        }
      }, { history, source });
    }

    moveClip(id, newStart) {
      this.updateProject((project) => {
        const clip = project.clips.find((item) => item.id === id);
        if (!clip) return;
        clip.start = C.clamp(Number(newStart) || 0, 0, Math.max(0, this.duration - clip.duration));
      }, { source: "timeline-move" });
    }

    trimClip(id, edge, deltaSeconds) {
      this.updateProject((project) => {
        const clip = project.clips.find((item) => item.id === id);
        if (!clip) return;
        const delta = Number(deltaSeconds) || 0;
        if (edge === "left") {
          const maxIn = clip.trimEnd - clip.trimStart - 0.35;
          const actual = C.clamp(delta * (clip.speed || 1), -clip.trimStart, maxIn);
          clip.trimStart += actual;
          clip.start = Math.max(0, clip.start + actual / (clip.speed || 1));
        } else {
          const maxOut = clip.sourceDuration - clip.trimEnd;
          const actual = C.clamp(delta * (clip.speed || 1), -0.35, maxOut);
          clip.trimEnd += actual;
        }
        clip.duration = Math.max(0.35, (clip.trimEnd - clip.trimStart) / (clip.speed || 1));
      }, { source: "timeline-trim" });
    }

    splitAtPlayhead() {
      const selected = this.selected;
      const time = this.state.ui.currentTime;
      let clip = selected?.type === "clip" ? selected.item : this.activeClip;
      if (!clip) {
        C.toast("Move the playhead over a video clip to split it", { type: "warn" });
        return false;
      }
      const inside = time > clip.start + 0.15 && time < clip.start + clip.duration - 0.15;
      if (!inside) {
        C.toast("Playhead is outside the selected clip", { type: "warn" });
        return false;
      }
      this.splitClipAtTimes(clip.id, [time]);
      C.toast("Clip split at playhead", { type: "success" });
      return true;
    }

    splitClipAtTimes(clipId, times) {
      const cuts = [...new Set(times.map((t) => Number(t.toFixed(3))))]
        .filter((t) => Number.isFinite(t))
        .sort((a, b) => a - b);
      if (!cuts.length) return false;
      let madeCuts = false;

      this.updateProject((project) => {
        const index = project.clips.findIndex((item) => item.id === clipId);
        if (index < 0) return;
        const clip = project.clips[index];
        const end = clip.start + clip.duration;
        const validCuts = cuts.filter((t) => t > clip.start + 0.18 && t < end - 0.18);
        if (!validCuts.length) return;
        madeCuts = true;

        const pieces = [];
        let cursor = clip.start;
        let sourceCursor = clip.trimStart;
        validCuts.forEach((cut, cutIndex) => {
          const duration = cut - cursor;
          pieces.push({
            ...C.clone(clip),
            id: cutIndex === 0 ? clip.id : C.uid("clip"),
            name: cutIndex === 0 ? clip.name : `${clip.name} ${cutIndex + 1}`,
            start: cursor,
            duration,
            trimStart: sourceCursor,
            trimEnd: sourceCursor + duration * (clip.speed || 1)
          });
          cursor = cut;
          sourceCursor += duration * (clip.speed || 1);
        });
        pieces.push({
          ...C.clone(clip),
          id: C.uid("clip"),
          name: `${clip.name} ${pieces.length + 1}`,
          start: cursor,
          duration: end - cursor,
          trimStart: sourceCursor,
          trimEnd: clip.trimEnd
        });

        project.clips.splice(index, 1, ...pieces);
        this.state.ui.selection = { type: "clip", id: pieces[pieces.length - 1].id };
      }, { source: "split" });

      return madeCuts;
    }

    /* ------------------------------------------------------------- captions */

    updateCaption(id, patch, { source = "inspector", history = true } = {}) {
      this.updateProject((project) => {
        const caption = project.captions.find((item) => item.id === id);
        if (!caption) return;
        Object.assign(caption, patch);
        if (patch.start !== undefined || patch.end !== undefined) {
          const [start, end] = C.clampRange(
            Number(caption.start) || 0,
            Number(caption.end) || 1,
            0,
            this.duration
          );
          caption.start = start;
          caption.end = end;
        }
      }, { history, source });
    }

    addCaptionAtPlayhead({ text = "New caption", kind = "caption", titleStyle = null } = {}) {
      const start = this.state.ui.currentTime;
      const end = Math.min(this.duration, start + (kind === "title" ? 3.2 : 2.4));
      const caption = {
        id: C.uid("cap"),
        start,
        end: Math.max(start + 0.6, end),
        text,
        kind,
        titleStyle,
        animation: "pop",
        emphasis: null
      };
      this.state.ui.selection = { type: "caption", id: caption.id };
      this.updateProject((project) => {
        project.captions.push(caption);
        project.duration = Math.max(project.duration, caption.end + 0.5);
      }, { source: "add-caption" });
      C.toast(kind === "title" ? "Text overlay added" : "Caption added at playhead", { type: "success" });
      return caption;
    }

    addTitlePreset(preset) {
      return this.addCaptionAtPlayhead({
        text: preset.text,
        kind: "title",
        titleStyle: preset.style
      });
    }

    moveCaption(id, newStart) {
      this.updateProject((project) => {
        const caption = project.captions.find((item) => item.id === id);
        if (!caption) return;
        const length = caption.end - caption.start;
        const start = C.clamp(Number(newStart) || 0, 0, Math.max(0, this.duration - length));
        caption.start = start;
        caption.end = start + length;
      }, { source: "timeline-move" });
    }

    trimCaption(id, edge, deltaSeconds) {
      this.updateProject((project) => {
        const caption = project.captions.find((item) => item.id === id);
        if (!caption) return;
        const delta = Number(deltaSeconds) || 0;
        if (edge === "left") {
          caption.start = C.clamp(caption.start + delta, 0, caption.end - 0.3);
        } else {
          caption.end = C.clamp(caption.end + delta, caption.start + 0.3, this.duration);
        }
      }, { source: "timeline-trim" });
    }

    /* ---------------------------------------------------------------- audio */

    updateAudio(id, patch, { source = "inspector", history = true } = {}) {
      this.updateProject((project) => {
        const track = project.audio.find((item) => item.id === id);
        if (!track) return;
        Object.assign(track, patch);
        if (patch.start !== undefined) {
          track.start = Math.max(0, Number(track.start) || 0);
        }
      }, { history, source });
    }

    moveAudio(id, newStart) {
      this.updateProject((project) => {
        const track = project.audio.find((item) => item.id === id);
        if (!track) return;
        track.start = C.clamp(Number(newStart) || 0, 0, Math.max(0, this.duration - track.duration));
      }, { source: "timeline-move" });
    }

    /* ----------------------------------------------------------- selection ops */

    deleteSelection() {
      const selected = this.selected;
      if (!selected) {
        C.toast("Select a clip, caption or audio track first", { type: "warn" });
        return false;
      }
      const { type, item } = selected;
      this.state.ui.selection = null;
      this.updateProject((project) => {
        if (type === "clip") project.clips = project.clips.filter((entry) => entry.id !== item.id);
        if (type === "caption") project.captions = project.captions.filter((entry) => entry.id !== item.id);
        if (type === "audio") project.audio = project.audio.filter((entry) => entry.id !== item.id);
      }, { source: "delete" });
      C.toast(`${type === "caption" ? "Caption" : type === "audio" ? "Audio track" : "Clip"} deleted`);
      return true;
    }

    duplicateSelection() {
      const selected = this.selected;
      if (!selected) {
        C.toast("Select something to duplicate", { type: "warn" });
        return null;
      }
      const { type, item } = selected;
      let copy;
      if (type === "clip") {
        copy = {
          ...C.clone(item),
          id: C.uid("clip"),
          name: `${item.name} copy`,
          start: item.start + item.duration + 0.15
        };
        this.state.ui.selection = { type: "clip", id: copy.id };
        this.updateProject((project) => {
          project.clips.push(copy);
          project.duration = Math.max(project.duration, copy.start + copy.duration + 0.5);
        }, { source: "duplicate" });
      } else if (type === "caption") {
        const length = item.end - item.start;
        copy = {
          ...C.clone(item),
          id: C.uid("cap"),
          start: item.end + 0.15,
          end: item.end + 0.15 + length
        };
        this.state.ui.selection = { type: "caption", id: copy.id };
        this.updateProject((project) => {
          project.captions.push(copy);
          project.duration = Math.max(project.duration, copy.end + 0.5);
        }, { source: "duplicate" });
      } else if (type === "audio") {
        copy = {
          ...C.clone(item),
          id: C.uid("audio"),
          name: `${item.name} copy`,
          start: item.start + item.duration + 0.15
        };
        this.state.ui.selection = { type: "audio", id: copy.id };
        this.updateProject((project) => {
          project.audio.push(copy);
          project.duration = Math.max(project.duration, copy.start + copy.duration + 0.5);
        }, { source: "duplicate" });
      }
      C.toast("Duplicated", { type: "success" });
      return copy;
    }

    /* --------------------------------------------------------------- export */

    updateExport(patch) {
      Object.assign(this.state.ui.export, patch);
      this.emit("export", { source: "export" });
    }

    openExport() {
      this.state.ui.export.open = true;
      this.state.ui.export.status = "idle";
      this.state.ui.export.progress = 0;
      this.state.ui.export.result = null;
      this.emit("export", { source: "open" });
    }

    closeExport() {
      this.state.ui.export.open = false;
      this.emit("export", { source: "close" });
    }
  }

  C.Store = Store;
})();
