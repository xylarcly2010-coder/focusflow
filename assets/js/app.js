/* ==========================================================================
   Cutline Studio — application bootstrap, keyboard shortcuts and toasts
   ========================================================================== */

(function () {
  "use strict";

  const C = window.Cutline;

  function boot() {
    const store = new C.Store();
    window.cutlineStore = store;

    new C.TopBar(store);
    new C.LeftSidebar(store);
    new C.PreviewCanvas(store);
    new C.InspectorPanel(store);
    new C.Timeline(store);
    new C.ExportModal(store);

    bindShortcuts(store);
    bindToasts();
    document.body.classList.add("app-ready");
  }

  function bindShortcuts(store) {
    document.addEventListener("keydown", (event) => {
      const target = event.target;
      const typing = target.closest?.("input, textarea, select, [contenteditable='true']");
      const meta = event.ctrlKey || event.metaKey;

      if (event.key === "Escape") {
        if (store.state.ui.export.open) {
          if (store.state.ui.export.status !== "running") store.closeExport();
          return;
        }
        if (store.state.ui.inspectorOpen && window.innerWidth <= 1180) {
          store.setInspector(false);
          return;
        }
      }

      if (meta && event.key.toLowerCase() === "z") {
        event.preventDefault();
        if (event.shiftKey) store.redo();
        else store.undo();
        return;
      }
      if (meta && event.key.toLowerCase() === "y") {
        event.preventDefault();
        store.redo();
        return;
      }
      if (meta && event.key.toLowerCase() === "e") {
        event.preventDefault();
        store.openExport();
        return;
      }

      if (typing) return;

      if (event.code === "Space") {
        event.preventDefault();
        store.togglePlay();
        return;
      }
      if (event.key === "Delete" || event.key === "Backspace") {
        event.preventDefault();
        store.deleteSelection();
        return;
      }
      if (event.key.toLowerCase() === "s") {
        event.preventDefault();
        store.splitAtPlayhead();
        return;
      }
      if (event.key.toLowerCase() === "d") {
        event.preventDefault();
        store.duplicateSelection();
        return;
      }
      if (event.key === "ArrowLeft") {
        event.preventDefault();
        store.seek(store.state.ui.currentTime - (event.shiftKey ? 5 : 1));
        return;
      }
      if (event.key === "ArrowRight") {
        event.preventDefault();
        store.seek(store.state.ui.currentTime + (event.shiftKey ? 5 : 1));
      }
    });
  }

  function bindToasts() {
    const region = document.getElementById("toast-region");
    let count = 0;

    document.addEventListener("cutline:toast", (event) => {
      const { message, type = "info", duration = 3200 } = event.detail || {};
      if (!message) return;

      const toast = document.createElement("div");
      toast.className = `toast toast-${type}`;
      const iconName = type === "success" ? "check" : type === "warn" ? "spark" : type === "error" ? "x" : "sparkles";
      toast.innerHTML = `
        <span class="toast-icon">${C.icon(iconName)}</span>
        <span class="toast-message">${C.escapeHtml(message)}</span>
        <button class="toast-close" type="button" aria-label="Dismiss notification">${C.icon("x")}</button>
      `;
      region.appendChild(toast);
      count += 1;

      const remove = () => {
        if (!toast.isConnected) return;
        toast.classList.add("is-leaving");
        setTimeout(() => {
          toast.remove();
          count -= 1;
        }, 240);
      };
      toast.querySelector(".toast-close").addEventListener("click", remove);
      setTimeout(remove, duration);

      const all = [...region.querySelectorAll(".toast")];
      if (all.length > 4 || count > 4) {
        all[0]?.remove();
        count = Math.max(0, count - 1);
      }
    });
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", boot, { once: true });
  } else {
    boot();
  }
})();
