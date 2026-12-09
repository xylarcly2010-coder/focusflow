/* ==========================================================================
   TopBar — project identity, aspect ratio, history, zoom and export trigger
   ========================================================================== */
(function (VS) {
  "use strict";
  const { icon, esc } = VS.util;

  const TopBar = {
    el: null,
    saveTimer: null,

    mount(el) {
      this.el = el;
      this.el.addEventListener("click", (event) => this.handleClick(event));
      this.el.addEventListener("input", (event) => this.handleInput(event));
      VS.store.on("structure", () => this.render());
      VS.store.on("history", () => this.render());
      this.render();
    },

    render() {
      if (!this.el) return;
      const { project } = VS.store.state;
      const canUndo = VS.store.canUndo();
      const canRedo = VS.store.canRedo();
      const zoom = Math.round(project.zoom * 100);

      const ratios = Object.entries(VS.ASPECTS)
        .map(([id, aspect]) => `
          <button type="button" class="ratio-btn${project.aspect === id ? " is-active" : ""}" data-aspect="${id}" aria-pressed="${project.aspect === id}" title="${aspect.note}">
            ${icon(aspect.icon)}<span>${id}</span>
          </button>`)
        .join("");

      this.el.innerHTML = `
        <div class="topbar-left">
          <div class="brand" aria-label="VANTA Studio">
            <span class="brand-mark">${icon("play")}</span>
            <span class="brand-text"><strong>VANTA</strong><small>AI STUDIO</small></span>
          </div>
          <span class="topbar-divider" aria-hidden="true"></span>
          <div class="project-block">
            <input id="project-title" class="project-title" value="${esc(project.title)}" aria-label="Project title" spellcheck="false" autocomplete="off">
            <span class="save-indicator" id="save-indicator"><span class="status-dot"></span>Saved locally</span>
          </div>
        </div>

        <div class="topbar-center">
          <div class="ratio-switch" role="group" aria-label="Aspect ratio">${ratios}</div>
          <div class="tool-group" role="group" aria-label="History">
            <button type="button" class="icon-btn" data-action="undo" title="Undo (Ctrl+Z)" aria-label="Undo" ${canUndo ? "" : "disabled"}>${icon("undo")}</button>
            <button type="button" class="icon-btn" data-action="redo" title="Redo (Ctrl+Shift+Z)" aria-label="Redo" ${canRedo ? "" : "disabled"}>${icon("redo")}</button>
          </div>
        </div>

        <div class="topbar-right">
          <div class="zoom-control" role="group" aria-label="Preview zoom">
            <button type="button" class="icon-btn icon-btn--sm" data-action="zoom-out" title="Zoom out" aria-label="Zoom out">${icon("minus")}</button>
            <span class="zoom-value" id="zoom-value">${zoom}%</span>
            <button type="button" class="icon-btn icon-btn--sm" data-action="zoom-in" title="Zoom in" aria-label="Zoom in">${icon("plus")}</button>
            <button type="button" class="icon-btn icon-btn--sm" data-action="zoom-fit" title="Fit to screen" aria-label="Fit preview to screen">${icon("fit")}</button>
          </div>
          <button type="button" class="btn btn-export" data-action="export">
            ${icon("download")}<span>Export</span>
          </button>
          <button type="button" class="icon-btn panel-toggle" data-panel="sidebar" aria-label="Open media and AI tools" title="Media & AI tools">${icon("film")}</button>
          <button type="button" class="icon-btn panel-toggle" data-panel="inspector" aria-label="Open properties inspector" title="Properties">${icon("sliders")}</button>
        </div>`;
    },

    handleClick(event) {
      const panelBtn = event.target.closest("[data-panel]");
      if (panelBtn) {
        if (VS.app && VS.app.togglePanel) VS.app.togglePanel(panelBtn.dataset.panel);
        return;
      }

      const ratioBtn = event.target.closest("[data-aspect]");
      if (ratioBtn) {
        VS.store.actions.setAspect(ratioBtn.dataset.aspect);
        return;
      }

      const actionBtn = event.target.closest("[data-action]");
      if (!actionBtn) return;
      const action = actionBtn.dataset.action;
      const { project } = VS.store.state;

      if (action === "undo") VS.store.actions.undo();
      if (action === "redo") VS.store.actions.redo();
      if (action === "zoom-in") VS.store.actions.setZoom(project.zoom + 0.1);
      if (action === "zoom-out") VS.store.actions.setZoom(project.zoom - 0.1);
      if (action === "zoom-fit") VS.store.actions.setZoom(1);
      if (action === "export") {
        if (VS.components.exportModal) VS.components.exportModal.open();
      }
    },

    handleInput(event) {
      if (event.target.id !== "project-title") return;
      VS.store.actions.setTitle(event.target.value);
      const indicator = this.el.querySelector("#save-indicator");
      if (indicator) {
        indicator.innerHTML = '<span class="status-dot status-dot--busy"></span>Saving…';
        window.clearTimeout(this.saveTimer);
        this.saveTimer = window.setTimeout(() => {
          if (indicator) indicator.innerHTML = '<span class="status-dot"></span>Saved locally';
        }, 650);
      }
    }
  };

  VS.components = VS.components || {};
  VS.components.topbar = TopBar;
})(window.VS);
