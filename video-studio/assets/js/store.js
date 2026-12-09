/* ==========================================================================
   VANTA Studio — central project store, timeline state and history
   ========================================================================== */
(function (global) {
  "use strict";
  const VS = global.VS;
  const { clamp, round, uid } = VS.util;

  const listeners = Object.create(null);
  let pendingSnapshot = null;
  let past = [];
  let future = [];

  const state = VS.createInitialState();

  /* ---------------------------------------------------------------- events */
  function on(event, handler) {
    (listeners[event] || (listeners[event] = [])).push(handler);
    return () => {
      listeners[event] = listeners[event].filter((fn) => fn !== handler);
    };
  }

  function notify(event) {
    const type = event || "structure";
    (listeners[type] || []).forEach((fn) => fn(state));
  }

  /* --------------------------------------------------------------- history */
  function snapshot() {
    return JSON.parse(
      JSON.stringify({
        title: state.project.title,
        aspect: state.project.aspect,
        clips: state.clips,
        captions: state.captions,
        texts: state.texts,
        audio: state.audio,
        media: state.media,
        captionStyle: state.project.captionStyle,
        captionsEnabled: state.project.captionsEnabled,
        credits: state.ui.credits
      })
    );
  }

  function restore(snap) {
    state.project.title = snap.title;
    state.project.aspect = snap.aspect;
    state.clips = snap.clips;
    state.captions = snap.captions;
    state.texts = snap.texts;
    state.audio = snap.audio;
    state.media = snap.media;
    state.project.captionStyle = snap.captionStyle;
    state.project.captionsEnabled = snap.captionsEnabled;
    state.ui.credits = snap.credits;

    const selected = state.project.selected;
    if (selected) {
      const pool =
        selected.type === "clip" ? state.clips :
        selected.type === "caption" ? state.captions :
        selected.type === "text" ? state.texts :
        selected.type === "audio" ? state.audio : [];
      if (!pool.some((item) => item.id === selected.id)) {
        state.project.selected = state.clips[0] ? { type: "clip", id: state.clips[0].id } : null;
      }
    }
    state.project.playhead = clamp(state.project.playhead, 0, duration());
  }

  function pushPast() {
    past.push(snapshot());
    if (past.length > 80) past.shift();
    future = [];
  }

  function beginEdit() {
    if (!pendingSnapshot) pendingSnapshot = snapshot();
  }

  function endEdit() {
    if (!pendingSnapshot) return;
    past.push(pendingSnapshot);
    if (past.length > 80) past.shift();
    future = [];
    pendingSnapshot = null;
    notify("history");
  }

  function cancelEdit() {
    pendingSnapshot = null;
  }

  function undo() {
    if (!past.length) return;
    future.push(snapshot());
    restore(past.pop());
    notify("structure");
    notify("time");
    notify("history");
  }

  function redo() {
    if (!future.length) return;
    past.push(snapshot());
    restore(future.pop());
    notify("structure");
    notify("time");
    notify("history");
  }

  function mutate(fn, options) {
    const opts = options || {};
    if (opts.history !== false) pushPast();
    fn();
    if (opts.event !== null) notify(opts.event || "structure");
    if (opts.history !== false) notify("history");
  }

  /* ------------------------------------------------------------- selectors */
  function duration() {
    const ends = [
      ...state.clips.map((clip) => clip.start + clip.duration),
      ...state.captions.map((cap) => cap.end),
      ...state.texts.map((text) => text.start + text.duration),
      ...state.audio.map((track) => track.start + track.duration),
      10
    ];
    return round(Math.max(...ends) + 1.5, 1);
  }

  function clipAt(time) {
    return state.clips.find((clip) => time >= clip.start && time < clip.start + clip.duration) || null;
  }

  function captionAt(time) {
    return state.captions.find((cap) => time >= cap.start && time <= cap.end) || null;
  }

  function textAt(time) {
    return state.texts.find((text) => time >= text.start && time < text.start + text.duration) || null;
  }

  function selectedItem() {
    const selected = state.project.selected;
    if (!selected) return null;
    const pool =
      selected.type === "clip" ? state.clips :
      selected.type === "caption" ? state.captions :
      selected.type === "text" ? state.texts :
      selected.type === "audio" ? state.audio : null;
    if (!pool) return null;
    const item = pool.find((entry) => entry.id === selected.id);
    return item ? { type: selected.type, item } : null;
  }

  function endOfVideo() {
    return state.clips.reduce((end, clip) => Math.max(end, clip.start + clip.duration), 0);
  }

  function select(type, id) {
    state.project.selected = type ? { type, id } : null;
    notify("structure");
  }

  function updateSelected(patch, options) {
    const opts = options || {};
    const selected = selectedItem();
    if (!selected) return;
    Object.assign(selected.item, patch);
    notify(opts.event || "preview");
    if (opts.timeline) notify("timeline");
  }

  /* --------------------------------------------------------------- actions */
  const actions = {
    setTitle(title) {
      state.project.title = title;
    },
    setTab(tab) {
      state.project.activeTab = tab;
      notify("structure");
    },
    setAspect(aspect) {
      if (!VS.ASPECTS[aspect]) return;
      state.project.aspect = aspect;
      notify("structure");
    },
    setZoom(zoom) {
      state.project.zoom = clamp(zoom, 0.55, 1.5);
      notify("structure");
    },
    setPps(pps) {
      state.project.pps = clamp(Number(pps) || 54, 28, 160);
      notify("timeline");
    },
    fitTimeline(availableWidth) {
      const width = Math.max(320, Number(availableWidth) || 900);
      state.project.pps = clamp((width - 28) / duration(), 28, 160);
      notify("timeline");
    },
    select,
    seek(time, options) {
      state.project.playhead = clamp(Number(time) || 0, 0, duration());
      if (!options || options.notify !== false) notify("time");
    },
    togglePlay(force) {
      state.project.playing = typeof force === "boolean" ? force : !state.project.playing;
      if (state.project.playing && state.project.playhead >= duration() - 0.05) {
        state.project.playhead = 0;
      }
      notify("transport");
      notify("time");
    },
    setVolume(value) {
      state.project.volume = clamp(Number(value) || 0, 0, 100);
      if (state.project.volume > 0) state.project.muted = false;
      notify("transport");
    },
    toggleMute() {
      state.project.muted = !state.project.muted;
      notify("transport");
    },
    toggleGuides() {
      state.ui.guides = !state.ui.guides;
      notify("preview");
    },
    toggleCaptions() {
      mutate(() => {
        state.project.captionsEnabled = !state.project.captionsEnabled;
      });
    },
    setCaptionStyle(styleId) {
      mutate(() => {
        state.project.captionStyle = styleId;
      });
    },
    setDraft(key, value) {
      state.ui[key] = value;
    },
    setAI(key, value) {
      state.ui[key] = value;
    },
    setSelectedMedia(id) {
      const media = state.media.find((item) => item.id === id);
      if (!media) return;
      state.ui.selectedMediaId = id;
      state.ui.trimStart = 0;
      state.ui.trimEnd = Math.min(media.duration, 8);
      state.ui.highlights = [];
      notify("structure");
    },
    setTrim(start, end) {
      const media = state.media.find((item) => item.id === state.ui.selectedMediaId);
      const max = media ? media.duration : 30;
      state.ui.trimStart = clamp(Number(start) || 0, 0, max - 0.5);
      state.ui.trimEnd = clamp(Number(end) || max, state.ui.trimStart + 0.5, max);
    },
    setHighlights(list) {
      state.ui.highlights = list || [];
      notify("structure");
    },
    addMediaItem(item) {
      state.media.unshift(item);
      state.ui.selectedMediaId = item.id;
      state.ui.trimStart = 0;
      state.ui.trimEnd = Math.min(item.duration, 8);
      notify("structure");
    },
    addClipFromMedia(mediaId, options) {
      const media = state.media.find((item) => item.id === mediaId);
      if (!media) return;
      const opts = options || {};
      const trimStart = clamp(Number(opts.trimStart) || 0, 0, Math.max(0, media.duration - 0.5));
      const clipDuration = clamp(Number(opts.duration) || media.duration - trimStart, 0.4, media.duration - trimStart);
      mutate(() => {
        const clip = {
          id: uid("clip"),
          mediaId: media.id,
          name: media.name,
          scene: media.scene,
          src: media.src || null,
          start: opts.start != null ? Math.max(0, opts.start) : endOfVideo(),
          duration: round(clipDuration, 1),
          trimStart: round(trimStart, 1),
          sourceDuration: media.duration,
          speed: 1,
          filter: "none",
          transition: "fade",
          x: 0, y: 0, scale: 100, rotation: 0, opacity: 100, volume: 80
        };
        state.clips.push(clip);
        state.project.selected = { type: "clip", id: clip.id };
        state.project.playhead = clip.start;
      });
    },
    addGeneratedMedia(item) {
      mutate(() => {
        state.media.unshift(item);
        state.ui.credits = Math.max(0, state.ui.credits - Math.max(1, Math.ceil(item.duration / 5)));
        const clip = {
          id: uid("clip"),
          mediaId: item.id,
          name: item.name,
          scene: item.scene,
          src: item.src || null,
          start: endOfVideo(),
          duration: item.duration,
          trimStart: 0,
          sourceDuration: item.duration,
          speed: 1,
          filter: "none",
          transition: "fade",
          x: 0, y: 0, scale: 100, rotation: 0, opacity: 100, volume: 80
        };
        state.clips.push(clip);
        state.project.selected = { type: "clip", id: clip.id };
        state.project.playhead = clip.start;
      });
    },
    updateClip(id, patch, options) {
      const clip = state.clips.find((item) => item.id === id);
      if (!clip) return;
      Object.assign(clip, patch);
      const opts = options || {};
      notify(opts.event || "preview");
    },
    updateCaption(id, patch, options) {
      const cap = state.captions.find((item) => item.id === id);
      if (!cap) return;
      Object.assign(cap, patch);
      const opts = options || {};
      notify(opts.event || "preview");
    },
    updateText(id, patch, options) {
      const text = state.texts.find((item) => item.id === id);
      if (!text) return;
      Object.assign(text, patch);
      notify((options && options.event) || "preview");
    },
    updateAudio(id, patch, options) {
      const track = state.audio.find((item) => item.id === id);
      if (!track) return;
      Object.assign(track, patch);
      notify((options && options.event) || "preview");
    },
    splitAtPlayhead() {
      const time = state.project.playhead;
      const selected = selectedItem();
      let clip = selected && selected.type === "clip" && time > selected.item.start + 0.25 && time < selected.item.start + selected.item.duration - 0.25
        ? selected.item
        : null;
      if (!clip) {
        clip = state.clips.find((item) => time > item.start + 0.25 && time < item.start + item.duration - 0.25);
      }
      if (!clip) return false;

      mutate(() => {
        const offset = time - clip.start;
        const right = {
          ...clip,
          id: uid("clip"),
          start: round(time, 2),
          duration: round(clip.duration - offset, 2),
          trimStart: round(clip.trimStart + offset * (clip.speed || 1), 2)
        };
        clip.duration = round(offset, 2);
        state.clips.push(right);
        state.clips.sort((a, b) => a.start - b.start);
        state.project.selected = { type: "clip", id: right.id };
      });
      return true;
    },
    duplicateSelected() {
      const selected = selectedItem();
      if (!selected) return false;
      mutate(() => {
        const copy = { ...selected.item, id: uid(selected.type) };
        if (selected.type === "clip") {
          copy.start = round(selected.item.start + selected.item.duration + 0.2, 2);
          state.clips.push(copy);
          state.clips.sort((a, b) => a.start - b.start);
        } else if (selected.type === "caption") {
          copy.start = round(selected.item.start + 0.4, 2);
          copy.end = round(selected.item.end + 0.4, 2);
          state.captions.push(copy);
        } else if (selected.type === "text") {
          copy.start = round(selected.item.start + 0.5, 2);
          state.texts.push(copy);
        } else if (selected.type === "audio") {
          copy.start = round(selected.item.start + 0.5, 2);
          state.audio.push(copy);
        }
        state.project.selected = { type: selected.type, id: copy.id };
      });
      return true;
    },
    deleteSelected() {
      const selected = selectedItem();
      if (!selected) return false;
      mutate(() => {
        if (selected.type === "clip") {
          state.clips = state.clips.filter((item) => item.id !== selected.item.id);
        } else if (selected.type === "caption") {
          state.captions = state.captions.filter((item) => item.id !== selected.item.id);
        } else if (selected.type === "text") {
          state.texts = state.texts.filter((item) => item.id !== selected.item.id);
        } else if (selected.type === "audio") {
          state.audio = state.audio.filter((item) => item.id !== selected.item.id);
        }
        state.project.selected = state.clips[0] ? { type: "clip", id: state.clips[0].id } : null;
        state.project.playhead = clamp(state.project.playhead, 0, duration());
      });
      return true;
    },
    addCaption(options) {
      const opts = options || {};
      const start = opts.start != null ? opts.start : state.project.playhead;
      const cap = {
        id: uid("cap"),
        text: opts.text || "New caption line",
        start: round(start, 2),
        end: round(start + (opts.duration || 2.5), 2),
        size: 64,
        color: "#ffffff",
        y: 82,
        style: state.project.captionStyle
      };
      mutate(() => {
        state.captions.push(cap);
        state.captions.sort((a, b) => a.start - b.start);
        state.project.selected = { type: "caption", id: cap.id };
        state.project.captionsEnabled = true;
      });
      return cap;
    },
    deleteCaption(id) {
      mutate(() => {
        state.captions = state.captions.filter((cap) => cap.id !== id);
        if (state.project.selected && state.project.selected.id === id) {
          state.project.selected = state.clips[0] ? { type: "clip", id: state.clips[0].id } : null;
        }
      });
    },
    replaceCaptions(list) {
      mutate(() => {
        state.captions = list;
        state.project.captionsEnabled = true;
        if (list[0]) state.project.selected = { type: "caption", id: list[0].id };
      });
    },
    addTextOverlay() {
      const content = (state.ui.draftOverlay || "").trim();
      if (!content) return false;
      const text = {
        id: uid("text"),
        text: content,
        start: round(state.project.playhead, 2),
        duration: 3,
        x: 50,
        y: 40,
        size: 56,
        color: "#ffffff",
        animation: "fade-up"
      };
      mutate(() => {
        state.texts.push(text);
        state.ui.draftOverlay = "";
        state.project.selected = { type: "text", id: text.id };
      });
      return true;
    },
    deleteText(id) {
      mutate(() => {
        state.texts = state.texts.filter((item) => item.id !== id);
        if (state.project.selected && state.project.selected.id === id) {
          state.project.selected = state.clips[0] ? { type: "clip", id: state.clips[0].id } : null;
        }
      });
    },
    addVoiceover(options) {
      const opts = options || {};
      const count = state.audio.filter((item) => item.type === "voice").length + 1;
      const track = {
        id: uid("aud"),
        name: opts.name || `Voiceover — Take ${count}`,
        start: opts.start != null ? round(opts.start, 2) : round(state.project.playhead, 2),
        duration: opts.duration || 6,
        volume: 100,
        fade: 0.3,
        type: "voice",
        src: opts.src || null
      };
      mutate(() => {
        state.audio.push(track);
        state.project.selected = { type: "audio", id: track.id };
      });
      return track;
    },
    deleteAudio(id) {
      mutate(() => {
        state.audio = state.audio.filter((item) => item.id !== id);
        if (state.project.selected && state.project.selected.id === id) {
          state.project.selected = state.clips[0] ? { type: "clip", id: state.clips[0].id } : null;
        }
      });
    },
    setExportSettings(patch) {
      Object.assign(state.ui.exportSettings, patch);
    },
    undo,
    redo,
    beginEdit,
    endEdit,
    cancelEdit
  };

  VS.store = {
    state,
    on,
    notify,
    actions,
    duration,
    clipAt,
    captionAt,
    textAt,
    selectedItem,
    endOfVideo,
    canUndo: () => past.length > 0,
    canRedo: () => future.length > 0
  };
})(window);
