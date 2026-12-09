/* ==========================================================================
   VANTA Studio — app shell, playback clock, toasts and global shortcuts
   ========================================================================== */
(function (VS) {
  "use strict";
  const { icon, esc } = VS.util;
  const store = VS.store;
  const state = store.state;

  /* ------------------------------------------------------------------ toasts */
  const TOAST_ICON = { success: "check", warn: "info", error: "info", info: "info" };

  VS.toast = function toast(message, type) {
    const region = document.getElementById("toast-region");
    if (!region) return;
    const kind = type || "info";
    const node = document.createElement("div");
    node.className = `toast toast--${kind}`;
    node.innerHTML = `<span class="toast-icon">${icon(TOAST_ICON[kind] || "info")}</span><span class="toast-text">${esc(message)}</span>`;
    region.appendChild(node);

    while (region.children.length > 4) region.firstElementChild.remove();

    window.setTimeout(() => {
      node.classList.add("is-leaving");
      window.setTimeout(() => node.remove(), 260);
    }, 2900);
  };

  /* ------------------------------------------------------------------ panels */
  const appEl = document.getElementById("app");
  const scrim = document.getElementById("scrim");

  VS.app = {
    togglePanel(panel) {
      const target = panel === "sidebar" ? "show-sidebar" : "show-inspector";
      const other = panel === "sidebar" ? "show-inspector" : "show-sidebar";
      appEl.classList.remove(other);
      appEl.classList.toggle(target);
      this.syncScrim();
    },
    closePanels() {
      appEl.classList.remove("show-sidebar", "show-inspector");
      this.syncScrim();
    },
    syncScrim() {
      const open = appEl.classList.contains("show-sidebar") || appEl.classList.contains("show-inspector");
      if (scrim) scrim.classList.toggle("is-visible", open);
    }
  };

  /* --------------------------------------------------------------- playback */
  let lastFrame = 0;

  function tick(now) {
    const delta = lastFrame ? Math.min(0.12, (now - lastFrame) / 1000) : 0;
    lastFrame = now;

    if (state.project.playing) {
      const end = store.endOfVideo();
      const next = state.project.playhead + delta;
      if (next >= end - 0.02) {
        store.actions.seek(end);
        store.actions.togglePlay(false);
      } else {
        store.actions.seek(next);
      }
    }
    window.requestAnimationFrame(tick);
  }

  /* -------------------------------------------------------------- shortcuts */
  function isTyping(target) {
    if (!target || !target.matches) return false;
    return target.matches('input, textarea, select, [contenteditable="true"]');
  }

  function onKeydown(event) {
    if (isTyping(event.target)) return;
    if (document.getElementById("export-modal") && document.getElementById("export-modal").open) return;

    const mod = event.ctrlKey || event.metaKey;

    if (mod && event.key.toLowerCase() === "z") {
      event.preventDefault();
      if (event.shiftKey) store.actions.redo();
      else store.actions.undo();
      return;
    }
    if (mod && event.key.toLowerCase() === "y") {
      event.preventDefault();
      store.actions.redo();
      return;
    }

    switch (event.key) {
      case " ":
        event.preventDefault();
        store.actions.togglePlay();
        break;
      case "ArrowLeft":
        event.preventDefault();
        store.actions.seek(state.project.playhead - (event.shiftKey ? 5 : 1));
        break;
      case "ArrowRight":
        event.preventDefault();
        store.actions.seek(state.project.playhead + (event.shiftKey ? 5 : 1));
        break;
      case "Home":
        event.preventDefault();
        store.actions.seek(0);
        break;
      case "End":
        event.preventDefault();
        store.actions.seek(store.duration());
        break;
      case "Escape":
        VS.app.closePanels();
        break;
      case "+":
      case "=":
        store.actions.setPps(state.project.pps + 10);
        break;
      case "-":
        store.actions.setPps(state.project.pps - 10);
        break;
      case "m":
      case "M":
        store.actions.toggleMute();
        break;
      case "s":
      case "S":
        if (store.actions.splitAtPlayhead()) VS.toast("Clip split at playhead", "success");
        else VS.toast("Move the playhead over a clip to split", "warn");
        break;
      case "e":
      case "E":
        VS.components.exportModal.open();
        break;
      case "Delete":
      case "Backspace":
        event.preventDefault();
        if (store.actions.deleteSelected()) VS.toast("Deleted from timeline", "info");
        break;
      case "?":
        VS.toast("Space play · ←/→ seek · S split · E export · Ctrl+Z undo", "info");
        break;
      default:
        break;
    }
  }

  /* -------------------------------------------------------------------- boot */
  function boot() {
    const $ = (id) => document.getElementById(id);

    VS.components.sidebar.mount($("sidebar"));
    VS.components.preview.mount($("preview"));
    VS.components.inspector.mount($("inspector"));
    VS.components.timeline.mount($("timeline"));
    VS.components.exportModal.mount($("export-modal"));
    VS.components.topbar.mount($("topbar"));

    if (scrim) {
      scrim.addEventListener("click", () => {
        VS.app.closePanels();
        if (VS.components.exportModal.el && VS.components.exportModal.el.open) {
          VS.components.exportModal.close();
        }
      });
    }

    document.addEventListener("keydown", onKeydown);

    store.on("structure", () => {
      document.title = `${state.project.title} — VANTA Studio`;
    });
    store.on("history", () => {
      const undo = document.querySelector('[data-action="undo"]');
      const redo = document.querySelector('[data-action="redo"]');
      if (undo) undo.disabled = !store.canUndo();
      if (redo) redo.disabled = !store.canRedo();
    });

    window.requestAnimationFrame(tick);

    if (!window.sessionStorage.getItem("vanta-welcomed")) {
      window.sessionStorage.setItem("vanta-welcomed", "1");
      window.setTimeout(() => {
        VS.toast("Sample project loaded — press Space to preview", "info");
      }, 700);
    }
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", boot);
  } else {
    boot();
  }
})(window.VS);
